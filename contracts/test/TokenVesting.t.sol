// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {MockToken} from "../src/MockToken.sol";
import {TokenVesting} from "../src/TokenVesting.sol";

contract TokenVestingTest is Test {
    MockToken public token;
    TokenVesting public vesting;

    address public owner = address(this);
    address public beneficiary = makeAddr("beneficiary");
    address public stranger = makeAddr("stranger");

    uint256 public constant INITIAL_SUPPLY = 1_000_000 ether;
    uint256 public constant ALLOCATION = 100_000 ether;
    uint256 public constant CLIFF = 30 days;
    uint256 public constant DURATION = 365 days;

    function setUp() public {
        token = new MockToken(INITIAL_SUPPLY);
        vesting = new TokenVesting(address(token));
        token.approve(address(vesting), type(uint256).max);
    }

    function test_CreateSchedule() public {
        bytes32 id = vesting.createSchedule(beneficiary, ALLOCATION, CLIFF, DURATION, true);

        (
            address schedBeneficiary,
            uint256 totalAmount,
            uint256 claimedAmount,
            uint256 start,
            uint256 cliffDuration,
            uint256 vestingDuration,
            bool revocable,
            bool revoked
        ) = vesting.schedules(id);

        assertEq(schedBeneficiary, beneficiary);
        assertEq(totalAmount, ALLOCATION);
        assertEq(claimedAmount, 0);
        assertEq(start, block.timestamp);
        assertEq(cliffDuration, CLIFF);
        assertEq(vestingDuration, DURATION);
        assertTrue(revocable);
        assertFalse(revoked);
        assertEq(token.balanceOf(address(vesting)), ALLOCATION);

        bytes32[] memory ids = vesting.getBeneficiarySchedules(beneficiary);
        assertEq(ids.length, 1);
        assertEq(ids[0], id);
    }

    function test_RevertCreateSchedule_InvalidInputs() public {
        vm.expectRevert(TokenVesting.ZeroAddress.selector);
        vesting.createSchedule(address(0), ALLOCATION, CLIFF, DURATION, true);

        vm.expectRevert(TokenVesting.ZeroAmount.selector);
        vesting.createSchedule(beneficiary, 0, CLIFF, DURATION, true);

        vm.expectRevert(TokenVesting.InvalidDuration.selector);
        vesting.createSchedule(beneficiary, ALLOCATION, 0, 0, true);

        vm.expectRevert(TokenVesting.CliffExceedsDuration.selector);
        vesting.createSchedule(beneficiary, ALLOCATION, DURATION + 1, DURATION, true);
    }

    function test_NothingVestedBeforeCliff() public {
        bytes32 id = vesting.createSchedule(beneficiary, ALLOCATION, CLIFF, DURATION, true);

        vm.warp(block.timestamp + CLIFF - 1);
        assertEq(vesting.vestedAmount(id), 0);
        assertEq(vesting.claimableAmount(id), 0);

        vm.prank(beneficiary);
        vm.expectRevert(TokenVesting.NothingToClaim.selector);
        vesting.claim(id);
    }

    function test_LinearVestingAndClaim() public {
        bytes32 id = vesting.createSchedule(beneficiary, ALLOCATION, CLIFF, DURATION, true);

        // Warp to halfway through vesting
        vm.warp(block.timestamp + DURATION / 2);
        uint256 expectedVested = (ALLOCATION * (DURATION / 2)) / DURATION;
        assertEq(vesting.vestedAmount(id), expectedVested);
        assertEq(vesting.claimableAmount(id), expectedVested);

        vm.prank(beneficiary);
        vesting.claim(id);
        assertEq(token.balanceOf(beneficiary), expectedVested);
        assertEq(vesting.claimableAmount(id), 0);

        // Warp past full duration
        vm.warp(block.timestamp + DURATION);
        assertEq(vesting.vestedAmount(id), ALLOCATION);
        assertEq(vesting.claimableAmount(id), ALLOCATION - expectedVested);

        vm.prank(beneficiary);
        vesting.claim(id);
        assertEq(token.balanceOf(beneficiary), ALLOCATION);
        assertEq(vesting.claimableAmount(id), 0);
    }

    function test_RevertClaim_Unauthorized() public {
        bytes32 id = vesting.createSchedule(beneficiary, ALLOCATION, CLIFF, DURATION, true);
        vm.warp(block.timestamp + DURATION);

        vm.prank(stranger);
        vm.expectRevert(TokenVesting.Unauthorized.selector);
        vesting.claim(id);
    }

    function test_RevokeSchedule() public {
        bytes32 id = vesting.createSchedule(beneficiary, ALLOCATION, CLIFF, DURATION, true);
        uint256 ownerBalanceBefore = token.balanceOf(owner);

        // Warp to 1/4 of duration (past 30-day cliff)
        vm.warp(block.timestamp + 90 days);
        uint256 vested = vesting.vestedAmount(id);
        uint256 unvested = ALLOCATION - vested;

        vesting.revoke(id);

        assertEq(token.balanceOf(owner), ownerBalanceBefore + unvested);
        assertEq(vesting.vestedAmount(id), vested);
        assertEq(vesting.claimableAmount(id), vested);

        // Beneficiary can still claim their vested tokens after revocation
        vm.prank(beneficiary);
        vesting.claim(id);
        assertEq(token.balanceOf(beneficiary), vested);

        // Cannot revoke twice
        vm.expectRevert(TokenVesting.AlreadyRevoked.selector);
        vesting.revoke(id);
    }

    function test_RevertRevoke_NotRevocable() public {
        bytes32 id = vesting.createSchedule(beneficiary, ALLOCATION, CLIFF, DURATION, false);
        vm.expectRevert(TokenVesting.NotRevocable.selector);
        vesting.revoke(id);
    }

    function testFuzz_LinearVesting(uint256 amount, uint256 cliff, uint256 duration, uint256 elapsed) public {
        amount = bound(amount, 1, 10_000_000 ether);
        duration = bound(duration, 1 days, 10 * 365 days);
        cliff = bound(cliff, 0, duration);
        elapsed = bound(elapsed, 0, duration * 2);

        token.mint(owner, amount);
        bytes32 id = vesting.createSchedule(beneficiary, amount, cliff, duration, true);

        vm.warp(block.timestamp + elapsed);

        uint256 vested = vesting.vestedAmount(id);
        if (elapsed < cliff) {
            assertEq(vested, 0);
        } else if (elapsed >= duration) {
            assertEq(vested, amount);
        } else {
            assertEq(vested, (amount * elapsed) / duration);
        }
    }

    function testFuzz_RevokePreservesVested(uint256 amount, uint256 elapsed) public {
        amount = bound(amount, 1, 10_000_000 ether);
        elapsed = bound(elapsed, CLIFF, DURATION);

        token.mint(owner, amount);
        bytes32 id = vesting.createSchedule(beneficiary, amount, CLIFF, DURATION, true);

        vm.warp(block.timestamp + elapsed);
        uint256 expectedVested = vesting.vestedAmount(id);

        vesting.revoke(id);

        assertEq(vesting.vestedAmount(id), expectedVested);
        assertEq(vesting.claimableAmount(id), expectedVested);

        if (expectedVested > 0) {
            vm.prank(beneficiary);
            vesting.claim(id);
            assertEq(token.balanceOf(beneficiary), expectedVested);
        }
    }
}
