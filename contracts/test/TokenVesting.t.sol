// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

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
        uint256 startTs = block.timestamp;
        vm.expectEmit(false, true, false, true);
        emit TokenVesting.ScheduleCreated(bytes32(0), beneficiary, ALLOCATION, startTs, CLIFF, DURATION, true);

        bytes32 id = vesting.createSchedule(beneficiary, ALLOCATION, CLIFF, DURATION, true);

        assertTrue(vesting.exists(id));
        TokenVesting.VestingSchedule memory s = vesting.getSchedule(id);

        assertEq(s.beneficiary, beneficiary);
        assertEq(s.totalAmount, ALLOCATION);
        assertEq(s.claimedAmount, 0);
        assertEq(s.start, startTs);
        assertEq(s.cliffDuration, CLIFF);
        assertEq(s.vestingDuration, DURATION);
        assertEq(s.revokedAt, 0);
        assertTrue(s.revocable);
        assertFalse(s.revoked);
        assertEq(token.balanceOf(address(vesting)), ALLOCATION);
        assertEq(vesting.getScheduleCount(beneficiary), 1);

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

    function test_RevertCreateSchedule_Unauthorized() public {
        vm.prank(stranger);
        vm.expectRevert(TokenVesting.NotOwner.selector);
        vesting.createSchedule(beneficiary, ALLOCATION, CLIFF, DURATION, true);
    }

    function test_RevertCreateSchedule_InsufficientAllowance() public {
        token.approve(address(vesting), ALLOCATION - 1);
        vm.expectRevert(
            abi.encodeWithSelector(
                bytes4(keccak256("ERC20InsufficientAllowance(address,uint256,uint256)")),
                address(vesting),
                ALLOCATION - 1,
                ALLOCATION
            )
        );
        vesting.createSchedule(beneficiary, ALLOCATION, CLIFF, DURATION, true);
    }

    function test_ExactBoundaries() public {
        uint256 startTs = block.timestamp;
        bytes32 id = vesting.createSchedule(beneficiary, ALLOCATION, CLIFF, DURATION, true);

        // cliff - 1: 0 vested
        vm.warp(startTs + CLIFF - 1);
        assertEq(vesting.vestedAmount(id), 0);
        assertEq(vesting.claimableAmount(id), 0);

        // cliff: exact cliff vested
        vm.warp(startTs + CLIFF);
        uint256 atCliff = (ALLOCATION * CLIFF) / DURATION;
        assertEq(vesting.vestedAmount(id), atCliff);
        assertGt(atCliff, 0);

        // duration - 1: strictly less than totalAmount
        vm.warp(startTs + DURATION - 1);
        assertEq(vesting.vestedAmount(id), (ALLOCATION * (DURATION - 1)) / DURATION);
        assertLt(vesting.vestedAmount(id), ALLOCATION);

        // duration: full totalAmount
        vm.warp(startTs + DURATION);
        assertEq(vesting.vestedAmount(id), ALLOCATION);
        assertEq(vesting.claimableAmount(id), ALLOCATION);
    }

    function test_DeterministicMidpointClaim() public {
        uint256 evenDuration = 360 days;
        uint256 startTs = block.timestamp;
        bytes32 id = vesting.createSchedule(beneficiary, ALLOCATION, CLIFF, evenDuration, true);

        vm.warp(startTs + evenDuration / 2);
        uint256 expected = ALLOCATION / 2;
        assertEq(vesting.vestedAmount(id), expected);
        assertEq(vesting.claimableAmount(id), expected);

        vm.prank(beneficiary);
        vesting.claim(id);
        assertEq(token.balanceOf(beneficiary), expected);
        assertEq(vesting.claimableAmount(id), 0);
    }

    function test_SequentialPartialClaims() public {
        uint256 startTs = block.timestamp;
        bytes32 id = vesting.createSchedule(beneficiary, ALLOCATION, CLIFF, DURATION, true);

        // Claim 1 at 25%
        vm.warp(startTs + DURATION / 4);
        uint256 claim1 = vesting.claimableAmount(id);
        vm.expectEmit(true, true, false, true);
        emit TokenVesting.TokensClaimed(id, beneficiary, claim1);
        vm.prank(beneficiary);
        vesting.claim(id);
        assertEq(token.balanceOf(beneficiary), claim1);

        // Claim 2 at 60%
        vm.warp(startTs + (DURATION * 60) / 100);
        uint256 claim2 = vesting.claimableAmount(id);
        vm.prank(beneficiary);
        vesting.claim(id);
        assertEq(token.balanceOf(beneficiary), claim1 + claim2);

        // Claim 3 at 100%
        vm.warp(startTs + DURATION);
        uint256 claim3 = vesting.claimableAmount(id);
        vm.prank(beneficiary);
        vesting.claim(id);
        assertEq(token.balanceOf(beneficiary), ALLOCATION);
        assertEq(claim1 + claim2 + claim3, ALLOCATION);
        assertEq(vesting.claimableAmount(id), 0);
    }

    function test_RevertClaim_Unauthorized() public {
        bytes32 id = vesting.createSchedule(beneficiary, ALLOCATION, CLIFF, DURATION, true);
        vm.warp(block.timestamp + DURATION);

        vm.prank(stranger);
        vm.expectRevert(TokenVesting.Unauthorized.selector);
        vesting.claim(id);
    }

    function test_RevokeSchedulePreservesTotalAndVested() public {
        uint256 startTs = block.timestamp;
        bytes32 id = vesting.createSchedule(beneficiary, ALLOCATION, CLIFF, DURATION, true);
        uint256 ownerBalanceBefore = token.balanceOf(owner);

        uint256 revokeTime = startTs + 90 days;
        vm.warp(revokeTime);
        uint256 vested = vesting.vestedAmount(id);
        uint256 unvested = ALLOCATION - vested;

        vm.expectEmit(true, true, false, true);
        emit TokenVesting.ScheduleRevoked(id, beneficiary, unvested);
        vesting.revoke(id);

        TokenVesting.VestingSchedule memory s = vesting.getSchedule(id);
        assertTrue(s.revoked);
        assertEq(s.revokedAt, revokeTime);
        assertEq(s.totalAmount, ALLOCATION); // totalAmount stays immutable
        assertEq(token.balanceOf(owner), ownerBalanceBefore + unvested);

        // Even after warping past full duration, vestedAmount remains capped at revokedAt
        vm.warp(startTs + DURATION * 2);
        assertEq(vesting.vestedAmount(id), vested);
        assertEq(vesting.claimableAmount(id), vested);

        vm.prank(beneficiary);
        vesting.claim(id);
        assertEq(token.balanceOf(beneficiary), vested);

        vm.expectRevert(TokenVesting.AlreadyRevoked.selector);
        vesting.revoke(id);
    }

    function test_RevertRevoke_UnauthorizedAndNotFoundAndNotRevocable() public {
        bytes32 missingId = keccak256("missing");
        assertFalse(vesting.exists(missingId));
        vm.expectRevert(TokenVesting.ScheduleNotFound.selector);
        vesting.revoke(missingId);

        bytes32 id = vesting.createSchedule(beneficiary, ALLOCATION, CLIFF, DURATION, false);

        vm.prank(stranger);
        vm.expectRevert(TokenVesting.NotOwner.selector);
        vesting.revoke(id);

        vm.expectRevert(TokenVesting.NotRevocable.selector);
        vesting.revoke(id);
    }

    function test_PaginatedBeneficiarySchedules() public {
        bytes32 id0 = vesting.createSchedule(beneficiary, 100 ether, CLIFF, DURATION, true);
        bytes32 id1 = vesting.createSchedule(beneficiary, 200 ether, CLIFF, DURATION, true);
        bytes32 id2 = vesting.createSchedule(beneficiary, 300 ether, CLIFF, DURATION, true);

        assertEq(vesting.getScheduleCount(beneficiary), 3);

        bytes32[] memory page1 = vesting.getBeneficiarySchedulesPaginated(beneficiary, 0, 2);
        assertEq(page1.length, 2);
        assertEq(page1[0], id0);
        assertEq(page1[1], id1);

        bytes32[] memory page2 = vesting.getBeneficiarySchedulesPaginated(beneficiary, 2, 5);
        assertEq(page2.length, 1);
        assertEq(page2[0], id2);

        bytes32[] memory empty = vesting.getBeneficiarySchedulesPaginated(beneficiary, 3, 2);
        assertEq(empty.length, 0);

        bytes32[] memory zeroLimit = vesting.getBeneficiarySchedulesPaginated(beneficiary, 0, 0);
        assertEq(zeroLimit.length, 0);
    }

    function test_RevertOwnerCallAfterRenounce() public {
        bytes32 id = vesting.createSchedule(beneficiary, ALLOCATION, CLIFF, DURATION, true);
        vesting.renounceOwnership();

        vm.expectRevert(TokenVesting.NotOwner.selector);
        vesting.createSchedule(beneficiary, ALLOCATION, CLIFF, DURATION, true);

        vm.expectRevert(TokenVesting.NotOwner.selector);
        vesting.revoke(id);
    }

    function test_RevertClaim_UnknownId() public {
        vm.prank(beneficiary);
        vm.expectRevert(TokenVesting.Unauthorized.selector);
        vesting.claim(keccak256("unknown"));
    }

    function test_CliffEqualsVestingDuration() public {
        uint256 startTs = block.timestamp;
        bytes32 id = vesting.createSchedule(beneficiary, ALLOCATION, DURATION, DURATION, true);

        vm.warp(startTs + DURATION - 1);
        assertEq(vesting.vestedAmount(id), 0);

        vm.warp(startTs + DURATION);
        assertEq(vesting.vestedAmount(id), ALLOCATION);
    }

    function testFuzz_MonotonicVestingAndConservation(
        uint256 amount,
        uint256 cliff,
        uint256 duration,
        uint256 t1,
        uint256 t2
    ) public {
        amount = bound(amount, 1, 10_000_000 ether);
        duration = bound(duration, 1 days, 10 * 365 days);
        cliff = bound(cliff, 0, duration);
        t1 = bound(t1, 0, duration * 2);
        t2 = bound(t2, t1, duration * 2);

        token.mint(owner, amount);
        uint256 startTs = block.timestamp;
        bytes32 id = vesting.createSchedule(beneficiary, amount, cliff, duration, true);

        vm.warp(startTs + t1);
        uint256 vested1 = vesting.vestedAmount(id);
        assertLe(vested1, amount);

        if (vested1 > 0) {
            vm.prank(beneficiary);
            vesting.claim(id);
        }

        vm.warp(startTs + t2);
        uint256 vested2 = vesting.vestedAmount(id);
        assertGe(vested2, vested1); // monotonic vesting
        assertLe(vested2, amount);

        TokenVesting.VestingSchedule memory s = vesting.getSchedule(id);
        assertLe(s.claimedAmount, vested2);
        assertLe(vested2, s.totalAmount);

        // Token conservation: contract balance + beneficiary balance == totalAmount
        assertEq(token.balanceOf(address(vesting)) + token.balanceOf(beneficiary), amount);
    }

    function testFuzz_RevokePreservesVestedAndSolvency(uint256 amount, uint256 elapsed, uint256 postRevokeElapsed)
        public
    {
        amount = bound(amount, 1, 10_000_000 ether);
        elapsed = bound(elapsed, 0, DURATION * 2);
        postRevokeElapsed = bound(postRevokeElapsed, 0, DURATION * 2);

        token.mint(owner, amount);
        uint256 startTs = block.timestamp;
        bytes32 id = vesting.createSchedule(beneficiary, amount, CLIFF, DURATION, true);

        vm.warp(startTs + elapsed);
        uint256 ownerBefore = token.balanceOf(owner);
        uint256 vestedAtRevoke = vesting.vestedAmount(id);

        vesting.revoke(id);
        uint256 ownerReturned = token.balanceOf(owner) - ownerBefore;

        vm.warp(startTs + elapsed + postRevokeElapsed);
        assertEq(vesting.vestedAmount(id), vestedAtRevoke);
        assertGe(token.balanceOf(address(vesting)), vesting.claimableAmount(id)); // solvency

        if (vesting.claimableAmount(id) > 0) {
            vm.prank(beneficiary);
            vesting.claim(id);
        }

        assertEq(token.balanceOf(address(vesting)) + ownerReturned + token.balanceOf(beneficiary), amount);
    }
}
