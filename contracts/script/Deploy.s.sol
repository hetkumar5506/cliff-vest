// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Script, console2} from "forge-std/Script.sol";
import {MockToken} from "../src/MockToken.sol";
import {TokenVesting} from "../src/TokenVesting.sol";

/// @title Deploy
/// @notice Deploys MockToken (VEST) and TokenVesting to the target network.
contract Deploy is Script {
    uint256 public constant INITIAL_SUPPLY = 10_000_000 ether;

    function run() external returns (MockToken token, TokenVesting vesting) {
        uint256 deployerPrivateKey = vm.envUint("PRIVATE_KEY");

        vm.startBroadcast(deployerPrivateKey);
        token = new MockToken(INITIAL_SUPPLY);
        vesting = new TokenVesting(address(token));
        vm.stopBroadcast();

        console2.log("MockToken deployed at:", address(token));
        console2.log("TokenVesting deployed at:", address(vesting));
        console2.log("Deploy block:", block.number);
    }
}
