module agent_flow::store {
    use sui::coin::{Self, Coin};
    use sui::sui::SUI;
    use sui::event;
    use std::string::String;

    /// Error codes
    const EInsufficientFee: u64 = 0;
    const EInsufficientPayment: u64 = 1;
    const EUnauthorized: u64 = 2;
    const EInvalidScore: u64 = 3;
    const EInvalidReceipt: u64 = 4;

    /// The fixed listing fee: 0 SUI
    const LISTING_FEE: u64 = 0;

    /// The main store object that holds the platform balance and stats
    #[allow(lint(coin_field))]
    public struct PlatformStore has key {
        id: UID,
        total_agents_listed: u64,
        admin_balance: Coin<SUI>,
    }

    /// Admin capability given to the deployer to withdraw funds
    public struct AdminCap has key, store {
        id: UID,
    }

    /// Represents a listed agent (shared object)
    public struct AgentListing has key, store {
        id: UID,
        name: String,
        description: String,
        image_url: String,
        blob_id: String,
        category: String,
        creator: address,
        price: u64,
        total_rating: u64,
        review_count: u64,
    }

    /// Event emitted when an agent is listed
    public struct AgentListed has copy, drop {
        agent_id: object::ID,
        name: String,
        description: String,
        image_url: String,
        blob_id: String,
        category: String,
        creator: address,
        price: u64,
    }

    /// Event emitted when a user buys an agent
    public struct AgentPurchased has copy, drop {
        agent_id: object::ID,
        buyer: address,
        price_paid: u64,
    }

    /// Event emitted when a user rates an agent
    public struct AgentRated has copy, drop {
        agent_id: object::ID,
        rater: address,
        score: u8,
    }

    /// A receipt of purchase that the buyer holds
    public struct PurchaseReceipt has key, store {
        id: UID,
        agent_id: object::ID,
    }

    fun init(ctx: &mut TxContext) {
        // Create the admin cap and transfer to deployer
        transfer::transfer(AdminCap {
            id: object::new(ctx),
        }, ctx.sender());

        // Create the shared platform store
        transfer::share_object(PlatformStore {
            id: object::new(ctx),
            total_agents_listed: 0,
            admin_balance: coin::zero<SUI>(ctx),
        });
    }

    #[test_only]
    public fun init_for_testing(ctx: &mut TxContext) {
        init(ctx);
    }

    /// List a new agent on the platform. Requires at least 5 SUI fee.
    /// The exact fee is split from the provided coin; any excess stays with the caller.
    #[allow(lint(self_transfer))]
    public fun list_agent(
        store: &mut PlatformStore,
        payment: &mut Coin<SUI>,
        name: String,
        description: String,
        image_url: String,
        blob_id: String,
        category: String,
        price: u64,
        ctx: &mut TxContext
    ) {
        // Ensure the coin has enough balance
        assert!(coin::value(payment) >= LISTING_FEE, EInsufficientFee);

        // Split exactly the listing fee from the provided coin
        let fee_coin = coin::split(payment, LISTING_FEE, ctx);

        // Add the fee to the store's accumulated balance
        coin::join(&mut store.admin_balance, fee_coin);

        // Create the agent listing object
        let agent_id_uid = object::new(ctx);
        let agent_id = object::uid_to_inner(&agent_id_uid);
        let creator = ctx.sender();

        let agent = AgentListing {
            id: agent_id_uid,
            name,
            description,
            image_url,
            blob_id,
            category,
            creator,
            price,
            total_rating: 0,
            review_count: 0,
        };

        // Emit the event for frontend indexing
        event::emit(AgentListed {
            agent_id,
            name,
            description,
            image_url,
            blob_id,
            category,
            creator,
            price,
        });

        // Update stats
        store.total_agents_listed = store.total_agents_listed + 1;

        // Share the listing so buyers can purchase it
        transfer::share_object(agent);
    }

    /// Purchase an agent and receive a PurchaseReceipt NFT
    #[allow(lint(self_transfer))]
    public fun buy_agent(
        listing: &AgentListing,
        payment: &mut Coin<SUI>,
        ctx: &mut TxContext
    ) {
        assert!(coin::value(payment) >= listing.price, EInsufficientPayment);

        // Pay the creator if price > 0
        if (listing.price > 0) {
            let payment_coin = coin::split(payment, listing.price, ctx);
            transfer::public_transfer(payment_coin, listing.creator);
        };

        let buyer = ctx.sender();
        let agent_id = object::id(listing);

        let receipt = PurchaseReceipt {
            id: object::new(ctx),
            agent_id,
        };

        event::emit(AgentPurchased {
            agent_id,
            buyer,
            price_paid: listing.price,
        });

        // Transfer the receipt to the buyer
        transfer::public_transfer(receipt, buyer);
    }

    /// Admin function to withdraw all accumulated platform fees
    #[allow(lint(self_transfer))]
    public fun withdraw_fees(
        _: &AdminCap,
        store: &mut PlatformStore,
        ctx: &mut TxContext
    ) {
        let amount = coin::value(&store.admin_balance);
        let withdrawn_coin = coin::split(&mut store.admin_balance, amount, ctx);
        transfer::public_transfer(withdrawn_coin, ctx.sender());
    }

    /// Update an existing agent listing. Can only be called by the creator.
    public fun update_agent(
        listing: &mut AgentListing,
        name: String,
        description: String,
        image_url: String,
        blob_id: String,
        price: u64,
        ctx: &mut TxContext
    ) {
        assert!(ctx.sender() == listing.creator, EUnauthorized);

        listing.name = name;
        listing.description = description;
        listing.image_url = image_url;
        listing.blob_id = blob_id;
        listing.price = price;
    }

    /// Rate an agent. Requires a valid PurchaseReceipt for the agent.
    public fun rate_agent(
        listing: &mut AgentListing,
        receipt: &PurchaseReceipt,
        score: u8,
        ctx: &mut TxContext
    ) {
        assert!(receipt.agent_id == object::id(listing), EInvalidReceipt);
        assert!(score >= 1 && score <= 5, EInvalidScore);

        listing.total_rating = listing.total_rating + (score as u64);
        listing.review_count = listing.review_count + 1;

        event::emit(AgentRated {
            agent_id: object::id(listing),
            rater: ctx.sender(),
            score,
        });
    }
}
