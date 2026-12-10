// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// @title MockToken
/// @notice Mintable ERC-20 token (VEST) for testing CliffVest on Ethereum Sepolia.
contract MockToken is ERC20, Ownable {
    /// @notice Deploys the VEST token and mints an initial supply to the deployer.
    /// @param initialSupply Initial token amount (in wei) to mint to the deployer.
    constructor(uint256 initialSupply) ERC20("CliffVest Token", "VEST") Ownable(msg.sender) {
        if (initialSupply > 0) {
            _mint(msg.sender, initialSupply);
        }
    }

    /// @notice Mints additional VEST tokens to a target address.
    /// @param to Recipient address.
    /// @param amount Amount of tokens (in wei) to mint.
    function mint(address to, uint256 amount) external onlyOwner {
        _mint(to, amount);
    }
}
