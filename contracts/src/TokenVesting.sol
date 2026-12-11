// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

/// @title TokenVesting
/// @notice On-chain linear token vesting with cliff, revocation, and deterministic schedule IDs.
contract TokenVesting is Ownable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    struct VestingSchedule {
        address beneficiary;
        uint256 totalAmount;
        uint256 claimedAmount;
        uint256 start;
        uint256 cliffDuration;
        uint256 vestingDuration;
        uint256 revokedAt;
        bool revocable;
        bool revoked;
    }

    /// @notice ERC-20 token being vested.
    IERC20 public immutable token;

    /// @notice Mapping from scheduleId to VestingSchedule.
    mapping(bytes32 => VestingSchedule) public schedules;

    /// @notice Mapping from beneficiary address to their schedule IDs.
    mapping(address => bytes32[]) private _beneficiarySchedules;

    /// @notice Monotonic nonce used to guarantee unique schedule IDs.
    uint256 private _scheduleNonce;

    error ZeroAmount();
    error ZeroAddress();
    error InvalidDuration();
    error CliffExceedsDuration();
    error NothingToClaim();
    error NotRevocable();
    error AlreadyRevoked();
    error Unauthorized();
    error NotOwner();
    error ScheduleNotFound();

    event ScheduleCreated(
        bytes32 indexed scheduleId,
        address indexed beneficiary,
        uint256 totalAmount,
        uint256 start,
        uint256 cliffDuration,
        uint256 vestingDuration,
        bool revocable
    );
    event TokensClaimed(bytes32 indexed scheduleId, address indexed beneficiary, uint256 amount);
    event ScheduleRevoked(bytes32 indexed scheduleId, address indexed beneficiary, uint256 unvestedReturned);

    /// @notice Initializes the vesting contract for a specific ERC-20 token.
    /// @param token_ Address of the ERC-20 token to vest.
    constructor(address token_) Ownable(msg.sender) {
        if (token_ == address(0)) revert ZeroAddress();
        token = IERC20(token_);
    }

    /// @dev Reverts with custom NotOwner() instead of OpenZeppelin's OwnableUnauthorizedAccount.
    function _checkOwner() internal view override {
        address currentOwner = owner();
        if (currentOwner == address(0) || currentOwner != _msgSender()) revert NotOwner();
    }

    /// @notice Creates a new vesting schedule and pulls tokens from the owner.
    /// @param beneficiary Address that will receive vested tokens.
    /// @param totalAmount Total token amount (in wei) allocated to the schedule.
    /// @param cliffDuration Duration (in seconds) before any tokens vest.
    /// @param vestingDuration Total vesting duration (in seconds) from start.
    /// @param revocable Whether the owner can revoke unvested tokens.
    /// @return scheduleId Deterministic identifier for the created schedule.
    function createSchedule(
        address beneficiary,
        uint256 totalAmount,
        uint256 cliffDuration,
        uint256 vestingDuration,
        bool revocable
    ) external onlyOwner returns (bytes32 scheduleId) {
        if (beneficiary == address(0)) revert ZeroAddress();
        if (totalAmount == 0) revert ZeroAmount();
        if (vestingDuration == 0) revert InvalidDuration();
        if (cliffDuration > vestingDuration) revert CliffExceedsDuration();

        scheduleId = keccak256(abi.encode(beneficiary, block.timestamp, _scheduleNonce++));

        token.safeTransferFrom(msg.sender, address(this), totalAmount);

        schedules[scheduleId] = VestingSchedule({
            beneficiary: beneficiary,
            totalAmount: totalAmount,
            claimedAmount: 0,
            start: block.timestamp,
            cliffDuration: cliffDuration,
            vestingDuration: vestingDuration,
            revokedAt: 0,
            revocable: revocable,
            revoked: false
        });

        _beneficiarySchedules[beneficiary].push(scheduleId);

        emit ScheduleCreated(
            scheduleId, beneficiary, totalAmount, block.timestamp, cliffDuration, vestingDuration, revocable
        );
    }

    /// @notice Returns whether a vesting schedule exists.
    /// @param scheduleId Identifier of the vesting schedule.
    /// @return True if the schedule exists, false otherwise.
    function exists(bytes32 scheduleId) external view returns (bool) {
        return schedules[scheduleId].beneficiary != address(0);
    }

    /// @notice Returns the full VestingSchedule struct for a given schedule ID.
    /// @param scheduleId Identifier of the vesting schedule.
    /// @return The VestingSchedule struct.
    function getSchedule(bytes32 scheduleId) external view returns (VestingSchedule memory) {
        return schedules[scheduleId];
    }

    /// @notice Returns the total amount of tokens vested for a schedule at the current timestamp.
    /// @dev Caps evaluation time at `revokedAt` if the schedule has been revoked, preserving `totalAmount`.
    /// @param scheduleId Identifier of the vesting schedule.
    /// @return Amount of vested tokens (in wei).
    function vestedAmount(bytes32 scheduleId) public view returns (uint256) {
        VestingSchedule storage s = schedules[scheduleId];
        if (s.totalAmount == 0) return 0;

        uint256 effectiveTime = s.revoked ? s.revokedAt : block.timestamp;
        if (effectiveTime < s.start + s.cliffDuration) return 0;
        if (effectiveTime >= s.start + s.vestingDuration) return s.totalAmount;

        uint256 elapsed = effectiveTime - s.start;
        return Math.mulDiv(s.totalAmount, elapsed, s.vestingDuration);
    }

    /// @notice Returns the amount of tokens currently available to claim for a schedule.
    /// @param scheduleId Identifier of the vesting schedule.
    /// @return Amount of claimable tokens (in wei).
    function claimableAmount(bytes32 scheduleId) public view returns (uint256) {
        return vestedAmount(scheduleId) - schedules[scheduleId].claimedAmount;
    }

    /// @notice Claims all currently available vested tokens for a schedule.
    /// @param scheduleId Identifier of the vesting schedule.
    function claim(bytes32 scheduleId) external nonReentrant {
        VestingSchedule storage s = schedules[scheduleId];
        if (s.beneficiary != msg.sender) revert Unauthorized();

        uint256 claimable = claimableAmount(scheduleId);
        if (claimable == 0) revert NothingToClaim();

        s.claimedAmount += claimable;
        token.safeTransfer(msg.sender, claimable);

        emit TokensClaimed(scheduleId, msg.sender, claimable);
    }

    /// @notice Revokes a revocable schedule, returning unvested tokens to the owner.
    /// @dev Preserves `totalAmount` and all already-vested tokens for the beneficiary to claim.
    /// @param scheduleId Identifier of the vesting schedule.
    function revoke(bytes32 scheduleId) external nonReentrant onlyOwner {
        VestingSchedule storage s = schedules[scheduleId];
        if (s.beneficiary == address(0)) revert ScheduleNotFound();
        if (!s.revocable) revert NotRevocable();
        if (s.revoked) revert AlreadyRevoked();

        uint256 vested = vestedAmount(scheduleId);
        uint256 unvested = s.totalAmount - vested;

        s.revoked = true;
        s.revokedAt = block.timestamp;

        if (unvested > 0) {
            token.safeTransfer(owner(), unvested);
        }

        emit ScheduleRevoked(scheduleId, s.beneficiary, unvested);
    }

    /// @notice Returns the number of vesting schedules associated with a beneficiary.
    /// @param beneficiary Address of the beneficiary.
    /// @return Number of schedules.
    function getScheduleCount(address beneficiary) external view returns (uint256) {
        return _beneficiarySchedules[beneficiary].length;
    }

    /// @notice Returns all schedule IDs associated with a beneficiary.
    /// @param beneficiary Address of the beneficiary.
    /// @return Array of schedule IDs.
    function getBeneficiarySchedules(address beneficiary) external view returns (bytes32[] memory) {
        return _beneficiarySchedules[beneficiary];
    }

    /// @notice Returns a paginated slice of schedule IDs associated with a beneficiary.
    /// @param beneficiary Address of the beneficiary.
    /// @param offset Starting index in the beneficiary's schedule list.
    /// @param limit Maximum number of schedule IDs to return.
    /// @return result Paginated array of schedule IDs.
    function getBeneficiarySchedulesPaginated(address beneficiary, uint256 offset, uint256 limit)
        external
        view
        returns (bytes32[] memory result)
    {
        bytes32[] storage all = _beneficiarySchedules[beneficiary];
        if (offset >= all.length || limit == 0) {
            return new bytes32[](0);
        }
        uint256 end = offset + limit;
        if (end > all.length) {
            end = all.length;
        }
        uint256 size = end - offset;
        result = new bytes32[](size);
        for (uint256 i = 0; i < size; i++) {
            result[i] = all[offset + i];
        }
    }
}
