use anchor_lang::prelude::*;
use anchor_lang::system_program;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

declare_id!("Edt6K7pNGkAhkuQNtNMDVZtJtNDm8CozJJrbMHZiHKaW");

/// Fixed listing fee in lamports (0 SOL)
pub const LISTING_FEE_LAMPORTS: u64 = 0;
/// Max platform fee: 10% (1000 bps)
pub const MAX_FEE_BPS: u16 = 1000;

#[program]
pub mod agent_store {
    use super::*;

    pub fn initialize_store(ctx: Context<InitializeStore>, fee_bps: u16) -> Result<()> {
        require!(fee_bps <= MAX_FEE_BPS, StoreError::FeeTooHigh);
        let store = &mut ctx.accounts.store;
        store.authority = ctx.accounts.authority.key();
        store.total_agents_listed = 0;
        store.fee_bps = fee_bps;
        store.bump = ctx.bumps.store;
        Ok(())
    }

    pub fn list_agent(
        ctx: Context<ListAgent>,
        name: String,
        description: String,
        image_url: String,
        metadata_uri: String,
        category: String,
        price_amount: u64,
        payment_mint: Option<Pubkey>,
    ) -> Result<()> {
        require!(name.len() <= 64, StoreError::StringTooLong);
        require!(description.len() <= 512, StoreError::StringTooLong);
        require!(image_url.len() <= 256, StoreError::StringTooLong);
        require!(metadata_uri.len() <= 256, StoreError::StringTooLong);
        require!(category.len() <= 32, StoreError::StringTooLong);

        if LISTING_FEE_LAMPORTS > 0 {
            let cpi_ctx = CpiContext::new(
                ctx.accounts.system_program.to_account_info(),
                system_program::Transfer {
                    from: ctx.accounts.creator.to_account_info(),
                    to: ctx.accounts.store.to_account_info(),
                },
            );
            system_program::transfer(cpi_ctx, LISTING_FEE_LAMPORTS)?;
        }

        let store = &mut ctx.accounts.store;
        let listing = &mut ctx.accounts.listing;
        listing.id = store.total_agents_listed;
        listing.creator = ctx.accounts.creator.key();
        listing.name = name.clone();
        listing.description = description;
        listing.image_url = image_url;
        listing.metadata_uri = metadata_uri;
        listing.category = category.clone();
        listing.price_amount = price_amount;
        listing.payment_mint = payment_mint;
        listing.total_rating = 0;
        listing.review_count = 0;
        listing.total_purchases = 0;
        listing.total_revenue = 0;
        listing.status = ListingStatus::Active;
        listing.bump = ctx.bumps.listing;

        store.total_agents_listed = store.total_agents_listed.checked_add(1).unwrap();

        emit!(AgentListed {
            listing: listing.key(),
            creator: listing.creator,
            name,
            category,
            price_amount,
            payment_mint,
        });

        Ok(())
    }

    pub fn update_agent(
        ctx: Context<UpdateAgent>,
        name: String,
        description: String,
        image_url: String,
        metadata_uri: String,
        price_amount: u64,
        payment_mint: Option<Pubkey>,
    ) -> Result<()> {
        require!(name.len() <= 64, StoreError::StringTooLong);
        require!(description.len() <= 512, StoreError::StringTooLong);
        require!(image_url.len() <= 256, StoreError::StringTooLong);
        require!(metadata_uri.len() <= 256, StoreError::StringTooLong);

        let listing = &mut ctx.accounts.listing;
        require!(listing.status != ListingStatus::Delisted, StoreError::ListingDelisted);

        listing.name = name;
        listing.description = description;
        listing.image_url = image_url;
        listing.metadata_uri = metadata_uri;
        listing.price_amount = price_amount;
        listing.payment_mint = payment_mint;

        Ok(())
    }

    pub fn buy_agent(ctx: Context<BuyAgent>) -> Result<()> {
        let store = &ctx.accounts.store;
        let listing = &mut ctx.accounts.listing;
        require!(listing.status != ListingStatus::Delisted, StoreError::ListingDelisted);
        require!(listing.payment_mint.is_none(), StoreError::InvalidPaymentMint);

        let price = listing.price_amount;
        if price > 0 {
            let fee = price
                .checked_mul(store.fee_bps as u64)
                .unwrap()
                .checked_div(10_000)
                .unwrap();
            let creator_share = price.checked_sub(fee).unwrap();

            if creator_share > 0 {
                let cpi_ctx = CpiContext::new(
                    ctx.accounts.system_program.to_account_info(),
                    system_program::Transfer {
                        from: ctx.accounts.buyer.to_account_info(),
                        to: ctx.accounts.creator.to_account_info(),
                    },
                );
                system_program::transfer(cpi_ctx, creator_share)?;
            }

            if fee > 0 {
                let fee_ctx = CpiContext::new(
                    ctx.accounts.system_program.to_account_info(),
                    system_program::Transfer {
                        from: ctx.accounts.buyer.to_account_info(),
                        to: ctx.accounts.treasury.to_account_info(),
                    },
                );
                system_program::transfer(fee_ctx, fee)?;
            }
        }

        listing.total_purchases = listing.total_purchases.checked_add(1).unwrap();
        listing.total_revenue = listing.total_revenue.checked_add(price).unwrap();

        let receipt = &mut ctx.accounts.receipt;
        receipt.buyer = ctx.accounts.buyer.key();
        receipt.listing = listing.key();
        receipt.rated = false;
        receipt.bump = ctx.bumps.receipt;

        emit!(AgentPurchased {
            listing: listing.key(),
            buyer: receipt.buyer,
            price_paid: price,
            payment_mint: None,
        });

        Ok(())
    }

    pub fn buy_agent_spl(ctx: Context<BuyAgentSpl>) -> Result<()> {
        let store = &ctx.accounts.store;
        let listing = &mut ctx.accounts.listing;
        require!(listing.status != ListingStatus::Delisted, StoreError::ListingDelisted);
        require!(
            listing.payment_mint == Some(ctx.accounts.mint.key()),
            StoreError::InvalidPaymentMint
        );

        let price = listing.price_amount;
        if price > 0 {
            let fee = price
                .checked_mul(store.fee_bps as u64)
                .unwrap()
                .checked_div(10_000)
                .unwrap();
            let creator_share = price.checked_sub(fee).unwrap();

            if creator_share > 0 {
                let cpi_ctx = CpiContext::new(
                    ctx.accounts.token_program.to_account_info(),
                    Transfer {
                        from: ctx.accounts.buyer_token_account.to_account_info(),
                        to: ctx.accounts.creator_token_account.to_account_info(),
                        authority: ctx.accounts.buyer.to_account_info(),
                    },
                );
                token::transfer(cpi_ctx, creator_share)?;
            }

            if fee > 0 {
                let fee_ctx = CpiContext::new(
                    ctx.accounts.token_program.to_account_info(),
                    Transfer {
                        from: ctx.accounts.buyer_token_account.to_account_info(),
                        to: ctx.accounts.treasury_token_account.to_account_info(),
                        authority: ctx.accounts.buyer.to_account_info(),
                    },
                );
                token::transfer(fee_ctx, fee)?;
            }
        }

        listing.total_purchases = listing.total_purchases.checked_add(1).unwrap();
        listing.total_revenue = listing.total_revenue.checked_add(price).unwrap();

        let receipt = &mut ctx.accounts.receipt;
        receipt.buyer = ctx.accounts.buyer.key();
        receipt.listing = listing.key();
        receipt.rated = false;
        receipt.bump = ctx.bumps.receipt;

        emit!(AgentPurchased {
            listing: listing.key(),
            buyer: receipt.buyer,
            price_paid: price,
            payment_mint: listing.payment_mint,
        });

        Ok(())
    }

    pub fn rate_agent(ctx: Context<RateAgent>, score: u8) -> Result<()> {
        require!(score >= 1 && score <= 5, StoreError::InvalidScore);
        let receipt = &mut ctx.accounts.receipt;
        require!(!receipt.rated, StoreError::AlreadyRated);

        let listing = &mut ctx.accounts.listing;
        listing.total_rating = listing.total_rating.checked_add(score as u64).unwrap();
        listing.review_count = listing.review_count.checked_add(1).unwrap();
        receipt.rated = true;

        emit!(AgentRated {
            listing: listing.key(),
            rater: ctx.accounts.buyer.key(),
            score,
        });

        Ok(())
    }

    pub fn report_listing(ctx: Context<ReportListing>, reason: String) -> Result<()> {
        require!(reason.len() <= 128, StoreError::StringTooLong);
        let listing = &mut ctx.accounts.listing;
        if listing.status == ListingStatus::Active {
            listing.status = ListingStatus::Flagged;
        }

        emit!(AgentFlagged {
            listing: listing.key(),
            reporter: ctx.accounts.reporter.key(),
            reason,
        });

        Ok(())
    }

    pub fn set_listing_status(
        ctx: Context<SetListingStatus>,
        status: ListingStatus,
    ) -> Result<()> {
        let listing = &mut ctx.accounts.listing;
        listing.status = status;
        Ok(())
    }
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace)]
pub enum ListingStatus {
    Active,
    Flagged,
    Delisted,
}

#[derive(Accounts)]
pub struct InitializeStore<'info> {
    #[account(
        init,
        payer = authority,
        space = 8 + PlatformStore::INIT_SPACE,
        seeds = [b"platform-store"],
        bump
    )]
    pub store: Account<'info, PlatformStore>,
    #[account(mut)]
    pub authority: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ListAgent<'info> {
    #[account(mut, seeds = [b"platform-store"], bump = store.bump)]
    pub store: Account<'info, PlatformStore>,
    #[account(
        init,
        payer = creator,
        space = 8 + AgentListing::INIT_SPACE,
        seeds = [b"agent", store.total_agents_listed.to_le_bytes().as_ref()],
        bump
    )]
    pub listing: Account<'info, AgentListing>,
    #[account(mut)]
    pub creator: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct UpdateAgent<'info> {
    #[account(mut, has_one = creator @ StoreError::Unauthorized)]
    pub listing: Account<'info, AgentListing>,
    pub creator: Signer<'info>,
}

#[derive(Accounts)]
pub struct BuyAgent<'info> {
    #[account(seeds = [b"platform-store"], bump = store.bump)]
    pub store: Account<'info, PlatformStore>,
    #[account(mut)]
    pub listing: Account<'info, AgentListing>,
    /// CHECK: Verified against listing.creator
    #[account(mut, address = listing.creator)]
    pub creator: UncheckedAccount<'info>,
    /// CHECK: Verified against store.authority
    #[account(mut, address = store.authority)]
    pub treasury: UncheckedAccount<'info>,
    #[account(
        init,
        payer = buyer,
        space = 8 + PurchaseReceipt::INIT_SPACE,
        seeds = [b"receipt", listing.key().as_ref(), buyer.key().as_ref()],
        bump
    )]
    pub receipt: Account<'info, PurchaseReceipt>,
    #[account(mut)]
    pub buyer: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct BuyAgentSpl<'info> {
    #[account(seeds = [b"platform-store"], bump = store.bump)]
    pub store: Account<'info, PlatformStore>,
    #[account(mut)]
    pub listing: Account<'info, AgentListing>,
    pub mint: Account<'info, Mint>,
    #[account(
        mut,
        token::mint = mint,
        token::authority = buyer
    )]
    pub buyer_token_account: Account<'info, TokenAccount>,
    #[account(
        mut,
        token::mint = mint,
        token::authority = listing.creator
    )]
    pub creator_token_account: Account<'info, TokenAccount>,
    #[account(
        mut,
        token::mint = mint,
        token::authority = store.authority
    )]
    pub treasury_token_account: Account<'info, TokenAccount>,
    #[account(
        init,
        payer = buyer,
        space = 8 + PurchaseReceipt::INIT_SPACE,
        seeds = [b"receipt", listing.key().as_ref(), buyer.key().as_ref()],
        bump
    )]
    pub receipt: Account<'info, PurchaseReceipt>,
    #[account(mut)]
    pub buyer: Signer<'info>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct RateAgent<'info> {
    #[account(mut)]
    pub listing: Account<'info, AgentListing>,
    #[account(
        mut,
        has_one = buyer @ StoreError::Unauthorized,
        has_one = listing @ StoreError::InvalidReceipt
    )]
    pub receipt: Account<'info, PurchaseReceipt>,
    pub buyer: Signer<'info>,
}

#[derive(Accounts)]
pub struct ReportListing<'info> {
    #[account(mut)]
    pub listing: Account<'info, AgentListing>,
    pub reporter: Signer<'info>,
}

#[derive(Accounts)]
pub struct SetListingStatus<'info> {
    #[account(seeds = [b"platform-store"], bump = store.bump, has_one = authority @ StoreError::Unauthorized)]
    pub store: Account<'info, PlatformStore>,
    #[account(mut)]
    pub listing: Account<'info, AgentListing>,
    pub authority: Signer<'info>,
}

#[account]
#[derive(InitSpace)]
pub struct PlatformStore {
    pub authority: Pubkey,
    pub total_agents_listed: u64,
    pub fee_bps: u16,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct AgentListing {
    pub id: u64,
    pub creator: Pubkey,
    #[max_len(64)]
    pub name: String,
    #[max_len(512)]
    pub description: String,
    #[max_len(256)]
    pub image_url: String,
    #[max_len(256)]
    pub metadata_uri: String,
    #[max_len(32)]
    pub category: String,
    pub price_amount: u64,
    pub payment_mint: Option<Pubkey>,
    pub total_rating: u64,
    pub review_count: u64,
    pub total_purchases: u64,
    pub total_revenue: u64,
    pub status: ListingStatus,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct PurchaseReceipt {
    pub buyer: Pubkey,
    pub listing: Pubkey,
    pub rated: bool,
    pub bump: u8,
}

#[event]
pub struct AgentListed {
    pub listing: Pubkey,
    pub creator: Pubkey,
    pub name: String,
    pub category: String,
    pub price_amount: u64,
    pub payment_mint: Option<Pubkey>,
}

#[event]
pub struct AgentPurchased {
    pub listing: Pubkey,
    pub buyer: Pubkey,
    pub price_paid: u64,
    pub payment_mint: Option<Pubkey>,
}

#[event]
pub struct AgentRated {
    pub listing: Pubkey,
    pub rater: Pubkey,
    pub score: u8,
}

#[event]
pub struct AgentFlagged {
    pub listing: Pubkey,
    pub reporter: Pubkey,
    pub reason: String,
}

#[error_code]
pub enum StoreError {
    #[msg("Unauthorized action")]
    Unauthorized,
    #[msg("Rating score must be between 1 and 5")]
    InvalidScore,
    #[msg("Invalid purchase receipt")]
    InvalidReceipt,
    #[msg("Listing already rated by this buyer")]
    AlreadyRated,
    #[msg("Input exceeds maximum allowed length")]
    StringTooLong,
    #[msg("Platform fee exceeds maximum 10%")]
    FeeTooHigh,
    #[msg("Invalid payment mint for listing")]
    InvalidPaymentMint,
    #[msg("Listing has been delisted")]
    ListingDelisted,
}
