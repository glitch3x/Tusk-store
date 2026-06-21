#[test_only]
module agent_flow::store_tests {
    use sui::test_scenario::{Self, Scenario};
    use sui::coin::{Self, Coin};
    use sui::sui::SUI;
    use std::string;
    use agent_flow::store::{Self, PlatformStore, AdminCap, AgentListing, PurchaseReceipt};

    const EInsufficientPayment: u64 = 1;


    const LISTING_FEE: u64 = 5_000_000_000;

    fun setup(): Scenario {
        let mut scenario = test_scenario::begin(@0xA);
        let ctx = test_scenario::ctx(&mut scenario);
        store::init_for_testing(ctx);
        scenario
    }

    #[test]
    fun test_list_agent() {
        let mut scenario = setup();
        let creator = @0xC;

        test_scenario::next_tx(&mut scenario, creator);
        {
            let mut store_obj = test_scenario::take_shared<PlatformStore>(&scenario);
            let mut payment = coin::mint_for_testing<SUI>(LISTING_FEE, test_scenario::ctx(&mut scenario));
            
            store::list_agent(
                &mut store_obj,
                &mut payment,
                string::utf8(b"Agent1"),
                string::utf8(b"Desc"),
                string::utf8(b"Img"),
                string::utf8(b"Blob1"),
                string::utf8(b"Category"),
                1_000_000_000,
                test_scenario::ctx(&mut scenario)
            );
            
            test_scenario::return_shared(store_obj);
            coin::burn_for_testing(payment);
        };

        // Verify the agent was listed
        test_scenario::next_tx(&mut scenario, creator);
        {
            let agent = test_scenario::take_shared<AgentListing>(&scenario);
            test_scenario::return_shared(agent);
        };

        test_scenario::end(scenario);
    }

    #[test]
    fun test_buy_agent() {
        let mut scenario = setup();
        let creator = @0xC;
        let buyer = @0xB;

        // List agent
        test_scenario::next_tx(&mut scenario, creator);
        {
            let mut store_obj = test_scenario::take_shared<PlatformStore>(&scenario);
            let mut payment = coin::mint_for_testing<SUI>(LISTING_FEE, test_scenario::ctx(&mut scenario));
            store::list_agent(
                &mut store_obj,
                &mut payment,
                string::utf8(b"Agent1"),
                string::utf8(b"Desc"),
                string::utf8(b"Img"),
                string::utf8(b"Blob1"),
                string::utf8(b"Category"),
                1_000_000_000, // 1 SUI
                test_scenario::ctx(&mut scenario)
            );
            test_scenario::return_shared(store_obj);
            coin::burn_for_testing(payment);
        };

        // Buy agent
        test_scenario::next_tx(&mut scenario, buyer);
        {
            let agent = test_scenario::take_shared<AgentListing>(&scenario);
            let mut payment = coin::mint_for_testing<SUI>(1_000_000_000, test_scenario::ctx(&mut scenario));
            
            store::buy_agent(&agent, &mut payment, test_scenario::ctx(&mut scenario));
            
            test_scenario::return_shared(agent);
            coin::burn_for_testing(payment);
        };

        // Verify buyer got receipt
        test_scenario::next_tx(&mut scenario, buyer);
        {
            let receipt = test_scenario::take_from_sender<PurchaseReceipt>(&scenario);
            test_scenario::return_to_sender(&scenario, receipt);
        };

        test_scenario::end(scenario);
    }

    #[test]
    #[expected_failure(abort_code = agent_flow::store::EInsufficientPayment)]
    fun test_buy_agent_insufficient_funds() {
        let mut scenario = setup();
        let creator = @0xC;
        let buyer = @0xB;

        // List agent
        test_scenario::next_tx(&mut scenario, creator);
        {
            let mut store_obj = test_scenario::take_shared<PlatformStore>(&scenario);
            let mut payment = coin::mint_for_testing<SUI>(LISTING_FEE, test_scenario::ctx(&mut scenario));
            store::list_agent(
                &mut store_obj,
                &mut payment,
                string::utf8(b"Agent1"),
                string::utf8(b"Desc"),
                string::utf8(b"Img"),
                string::utf8(b"Blob1"),
                string::utf8(b"Category"),
                1_000_000_000, // 1 SUI
                test_scenario::ctx(&mut scenario)
            );
            test_scenario::return_shared(store_obj);
            coin::burn_for_testing(payment);
        };

        // Attempt to buy with insufficient funds
        test_scenario::next_tx(&mut scenario, buyer);
        {
            let agent = test_scenario::take_shared<AgentListing>(&scenario);
            let mut payment = coin::mint_for_testing<SUI>(500_000_000, test_scenario::ctx(&mut scenario));
            
            store::buy_agent(&agent, &mut payment, test_scenario::ctx(&mut scenario));
            
            test_scenario::return_shared(agent);
            coin::burn_for_testing(payment);
        };

        test_scenario::end(scenario);
    }

    #[test]
    fun test_update_agent() {
        let mut scenario = setup();
        let creator = @0xC;

        // List agent
        test_scenario::next_tx(&mut scenario, creator);
        {
            let mut store_obj = test_scenario::take_shared<PlatformStore>(&scenario);
            let mut payment = coin::mint_for_testing<SUI>(LISTING_FEE, test_scenario::ctx(&mut scenario));
            store::list_agent(
                &mut store_obj,
                &mut payment,
                string::utf8(b"Agent1"),
                string::utf8(b"Desc"),
                string::utf8(b"Img"),
                string::utf8(b"Blob1"),
                string::utf8(b"Category"),
                1_000_000_000, // 1 SUI
                test_scenario::ctx(&mut scenario)
            );
            test_scenario::return_shared(store_obj);
            coin::burn_for_testing(payment);
        };

        // Update agent
        test_scenario::next_tx(&mut scenario, creator);
        {
            let mut agent = test_scenario::take_shared<AgentListing>(&scenario);
            
            store::update_agent(
                &mut agent,
                string::utf8(b"Agent1 Updated"),
                string::utf8(b"Desc Updated"),
                string::utf8(b"Img"),
                string::utf8(b"Blob2"),
                2_000_000_000, // 2 SUI
                test_scenario::ctx(&mut scenario)
            );
            
            test_scenario::return_shared(agent);
        };

        test_scenario::end(scenario);
    }

    #[test]
    #[expected_failure(abort_code = agent_flow::store::EUnauthorized)]
    fun test_update_agent_unauthorized() {
        let mut scenario = setup();
        let creator = @0xC;
        let attacker = @0xBAD;

        // List agent
        test_scenario::next_tx(&mut scenario, creator);
        {
            let mut store_obj = test_scenario::take_shared<PlatformStore>(&scenario);
            let mut payment = coin::mint_for_testing<SUI>(LISTING_FEE, test_scenario::ctx(&mut scenario));
            store::list_agent(
                &mut store_obj,
                &mut payment,
                string::utf8(b"Agent1"),
                string::utf8(b"Desc"),
                string::utf8(b"Img"),
                string::utf8(b"Blob1"),
                string::utf8(b"Category"),
                1_000_000_000, // 1 SUI
                test_scenario::ctx(&mut scenario)
            );
            test_scenario::return_shared(store_obj);
            coin::burn_for_testing(payment);
        };

        // Update agent as attacker
        test_scenario::next_tx(&mut scenario, attacker);
        {
            let mut agent = test_scenario::take_shared<AgentListing>(&scenario);
            
            store::update_agent(
                &mut agent,
                string::utf8(b"Attacker Name"),
                string::utf8(b"Desc"),
                string::utf8(b"Img"),
                string::utf8(b"Blob2"),
                2_000_000_000,
                test_scenario::ctx(&mut scenario)
            );
            
            test_scenario::return_shared(agent);
        };

        test_scenario::end(scenario);
    }

    #[test]
    fun test_withdraw_fees() {
        let mut scenario = setup();
        let admin = @0xA;
        let creator = @0xC;

        // List agent to generate fees
        test_scenario::next_tx(&mut scenario, creator);
        {
            let mut store_obj = test_scenario::take_shared<PlatformStore>(&scenario);
            let mut payment = coin::mint_for_testing<SUI>(LISTING_FEE, test_scenario::ctx(&mut scenario));
            store::list_agent(
                &mut store_obj,
                &mut payment,
                string::utf8(b"Agent1"),
                string::utf8(b"Desc"),
                string::utf8(b"Img"),
                string::utf8(b"Blob1"),
                string::utf8(b"Category"),
                1_000_000_000,
                test_scenario::ctx(&mut scenario)
            );
            test_scenario::return_shared(store_obj);
            coin::burn_for_testing(payment);
        };

        // Withdraw fees
        test_scenario::next_tx(&mut scenario, admin);
        {
            let admin_cap = test_scenario::take_from_sender<AdminCap>(&scenario);
            let mut store_obj = test_scenario::take_shared<PlatformStore>(&scenario);
            
            store::withdraw_fees(&admin_cap, &mut store_obj, test_scenario::ctx(&mut scenario));
            
            test_scenario::return_shared(store_obj);
            test_scenario::return_to_sender(&scenario, admin_cap);
        };

        // Verify admin received the funds
        test_scenario::next_tx(&mut scenario, admin);
        {
            // We expect the withdrawn funds + maybe gas coin (but in test we didn't mock gas coins per se, so take the withdrawn coin)
            let coin = test_scenario::take_from_sender<Coin<SUI>>(&scenario);
            assert!(coin::value(&coin) == LISTING_FEE, 0);
            test_scenario::return_to_sender(&scenario, coin);
        };

        test_scenario::end(scenario);
    }

    #[test]
    fun test_rate_agent() {
        let mut scenario = setup();
        let creator = @0xC;
        let buyer = @0xB;

        // List agent
        test_scenario::next_tx(&mut scenario, creator);
        {
            let mut store_obj = test_scenario::take_shared<PlatformStore>(&scenario);
            let mut payment = coin::mint_for_testing<SUI>(LISTING_FEE, test_scenario::ctx(&mut scenario));
            store::list_agent(
                &mut store_obj,
                &mut payment,
                string::utf8(b"Agent1"),
                string::utf8(b"Desc"),
                string::utf8(b"Img"),
                string::utf8(b"Blob1"),
                string::utf8(b"Category"),
                1_000_000_000,
                test_scenario::ctx(&mut scenario)
            );
            test_scenario::return_shared(store_obj);
            coin::burn_for_testing(payment);
        };

        // Buy agent
        test_scenario::next_tx(&mut scenario, buyer);
        {
            let agent = test_scenario::take_shared<AgentListing>(&scenario);
            let mut payment = coin::mint_for_testing<SUI>(1_000_000_000, test_scenario::ctx(&mut scenario));
            store::buy_agent(&agent, &mut payment, test_scenario::ctx(&mut scenario));
            test_scenario::return_shared(agent);
            coin::burn_for_testing(payment);
        };

        // Rate agent
        test_scenario::next_tx(&mut scenario, buyer);
        {
            let mut agent = test_scenario::take_shared<AgentListing>(&scenario);
            let receipt = test_scenario::take_from_sender<PurchaseReceipt>(&scenario);
            
            store::rate_agent(&mut agent, &receipt, 5, test_scenario::ctx(&mut scenario));
            
            test_scenario::return_shared(agent);
            test_scenario::return_to_sender(&scenario, receipt);
        };

        test_scenario::end(scenario);
    }

    #[test]
    #[expected_failure(abort_code = agent_flow::store::EInvalidScore)]
    fun test_rate_agent_invalid_score() {
        let mut scenario = setup();
        let creator = @0xC;
        let buyer = @0xB;

        // List agent
        test_scenario::next_tx(&mut scenario, creator);
        {
            let mut store_obj = test_scenario::take_shared<PlatformStore>(&scenario);
            let mut payment = coin::mint_for_testing<SUI>(LISTING_FEE, test_scenario::ctx(&mut scenario));
            store::list_agent(
                &mut store_obj,
                &mut payment,
                string::utf8(b"Agent1"),
                string::utf8(b"Desc"),
                string::utf8(b"Img"),
                string::utf8(b"Blob1"),
                string::utf8(b"Category"),
                1_000_000_000,
                test_scenario::ctx(&mut scenario)
            );
            test_scenario::return_shared(store_obj);
            coin::burn_for_testing(payment);
        };

        // Buy agent
        test_scenario::next_tx(&mut scenario, buyer);
        {
            let agent = test_scenario::take_shared<AgentListing>(&scenario);
            let mut payment = coin::mint_for_testing<SUI>(1_000_000_000, test_scenario::ctx(&mut scenario));
            store::buy_agent(&agent, &mut payment, test_scenario::ctx(&mut scenario));
            test_scenario::return_shared(agent);
            coin::burn_for_testing(payment);
        };

        // Rate agent
        test_scenario::next_tx(&mut scenario, buyer);
        {
            let mut agent = test_scenario::take_shared<AgentListing>(&scenario);
            let receipt = test_scenario::take_from_sender<PurchaseReceipt>(&scenario);
            
            store::rate_agent(&mut agent, &receipt, 6, test_scenario::ctx(&mut scenario)); // Invalid score
            
            test_scenario::return_shared(agent);
            test_scenario::return_to_sender(&scenario, receipt);
        };

        test_scenario::end(scenario);
    }
}
