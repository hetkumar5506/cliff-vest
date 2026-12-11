// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Script, console2} from "forge-std/Script.sol";
import {MockToken} from "../src/MockToken.sol";
import {TokenVesting} from "../src/TokenVesting.sol";

/// @title Deploy
/// @notice Deploys MockToken (VEST) and TokenVesting, and writes deployments/<chainId>.json.
contract Deploy is Script {
    uint256 public constant INITIAL_SUPPLY = 10_000_000 ether;

    function run() external returns (MockToken token, TokenVesting vesting) {
        vm.startBroadcast();
        token = new MockToken(INITIAL_SUPPLY);
        vesting = new TokenVesting(address(token));
        vm.stopBroadcast();

        string memory root = "deployment";
        vm.serializeAddress(root, "token", address(token));
        vm.serializeAddress(root, "vesting", address(vesting));
        string memory json = vm.serializeUint(root, "deployBlock", block.number);

        string memory path = string.concat("deployments/", vm.toString(block.chainid), ".json");
        vm.writeJson(json, path);

        console2.log("MockToken deployed at:", address(token));
        console2.log("TokenVesting deployed at:", address(vesting));
        console2.log("Deploy block:", block.number);
    }
}
