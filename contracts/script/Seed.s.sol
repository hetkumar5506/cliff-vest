// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Script, console2} from "forge-std/Script.sol";
import {MockToken} from "../src/MockToken.sol";
import {TokenVesting} from "../src/TokenVesting.sol";

/// @title Seed
/// @notice Approves TokenVesting and creates an initial vesting schedule for dashboard verification.
contract Seed is Script {
    function run() external returns (bytes32 scheduleId) {
        address tokenAddr = vm.envAddress("TOKEN_ADDRESS");
        address vestingAddr = vm.envAddress("VESTING_ADDRESS");
        address beneficiary = vm.envAddress("SEED_BENEFICIARY");

        uint256 amount = 100_000 ether;
        uint256 cliffDuration = 7 days;
        uint256 vestingDuration = 90 days;

        vm.startBroadcast();
        MockToken(tokenAddr).approve(vestingAddr, amount);
        scheduleId = TokenVesting(vestingAddr).createSchedule(beneficiary, amount, cliffDuration, vestingDuration, true);
        vm.stopBroadcast();

        console2.logBytes32(scheduleId);
    }
}
