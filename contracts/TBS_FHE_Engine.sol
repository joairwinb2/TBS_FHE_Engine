pragma solidity ^0.8.24;

import { FHE, euint32, ebool } from "@fhevm/solidity/lib/FHE.sol";
import { SepoliaConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract TBSFHEEngine is SepoliaConfig {
    using FHE for euint32;
    using FHE for ebool;

    error NotOwner();
    error NotProvider();
    error Paused();
    error InvalidBatch();
    error BatchClosed();
    error BatchNotClosed();
    error CooldownActive();
    error InvalidState();
    error StaleWrite();
    error NotInitialized();
    error InvalidRequest();

    address public owner;
    bool public paused;
    uint256 public constant MIN_INTERVAL = 5 seconds;
    uint256 public cooldownSeconds = 10;
    uint256 public batchSizeLimit = 100;

    mapping(address => bool) public isProvider;
    mapping(address => uint256) public lastActionAt;
    mapping(uint256 => Batch) public batches;
    mapping(uint256 => DecryptionContext) public decryptionContexts;
    mapping(address => mapping(uint256 => euint32)) public encryptedSubmissions;

    uint256 public modelVersion;
    uint256 public nextBatchId;
    uint256 public nextRequestId;

    struct Batch {
        uint256 id;
        uint256 modelVersion;
        bool isActive;
        bool isClosed;
        uint256 submissionCount;
        euint32 encryptedAggregate;
    }

    struct DecryptionContext {
        uint256 batchId;
        uint256 modelVersion;
        bytes32 stateHash;
        bool processed;
        address requester;
    }

    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);
    event ProviderAdded(address indexed provider);
    event ProviderRemoved(address indexed provider);
    event Paused(address indexed account);
    event Unpaused(address indexed account);
    event CooldownUpdated(uint256 oldCooldown, uint256 newCooldown);
    event BatchSizeLimitUpdated(uint256 oldLimit, uint256 newLimit);
    event BatchOpened(uint256 indexed batchId, uint256 modelVersion);
    event BatchClosed(uint256 indexed batchId);
    event EncryptedSubmitted(address indexed submitter, uint256 indexed batchId);
    event DecryptionRequested(uint256 indexed requestId, uint256 indexed batchId, address indexed requester);
    event DecryptionComplete(uint256 indexed requestId, uint256 indexed batchId, uint256 result);
    event ModelVersionUpdated(uint256 oldVersion, uint256 newVersion);

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier onlyProvider() {
        if (!isProvider[msg.sender]) revert NotProvider();
        _;
    }

    modifier whenNotPaused() {
        if (paused) revert Paused();
        _;
    }

    modifier checkCooldown() {
        if (block.timestamp < lastActionAt[msg.sender] + cooldownSeconds) {
            revert CooldownActive();
        }
        lastActionAt[msg.sender] = block.timestamp;
        _;
    }

    constructor() {
        owner = msg.sender;
        modelVersion = 1;
        nextBatchId = 1;
        nextRequestId = 1;
        emit OwnershipTransferred(address(0), msg.sender);
    }

    function transferOwnership(address newOwner) external onlyOwner {
        emit OwnershipTransferred(owner, newOwner);
        owner = newOwner;
    }

    function addProvider(address provider) external onlyOwner {
        isProvider[provider] = true;
        emit ProviderAdded(provider);
    }

    function removeProvider(address provider) external onlyOwner {
        isProvider[provider] = false;
        emit ProviderRemoved(provider);
    }

    function setPaused(bool _paused) external onlyOwner {
        if (_paused) {
            paused = true;
            emit Paused(msg.sender);
        } else {
            paused = false;
            emit Unpaused(msg.sender);
        }
    }

    function setCooldownSeconds(uint256 newCooldown) external onlyOwner {
        require(newCooldown >= MIN_INTERVAL, "Cooldown too short");
        uint256 oldCooldown = cooldownSeconds;
        cooldownSeconds = newCooldown;
        emit CooldownUpdated(oldCooldown, newCooldown);
    }

    function setBatchSizeLimit(uint256 newLimit) external onlyOwner {
        require(newLimit > 0, "Invalid batch size");
        uint256 oldLimit = batchSizeLimit;
        batchSizeLimit = newLimit;
        emit BatchSizeLimitUpdated(oldLimit, newLimit);
    }

    function updateModelVersion() external onlyOwner {
        uint256 oldVersion = modelVersion;
        modelVersion++;
        emit ModelVersionUpdated(oldVersion, modelVersion);
    }

    function openBatch() external onlyOwner whenNotPaused {
        uint256 batchId = nextBatchId++;
        batches[batchId] = Batch({
            id: batchId,
            modelVersion: modelVersion,
            isActive: true,
            isClosed: false,
            submissionCount: 0,
            encryptedAggregate: euint32(0)
        });
        emit BatchOpened(batchId, modelVersion);
    }

    function closeBatch(uint256 batchId) external onlyOwner {
        Batch storage batch = batches[batchId];
        if (batch.id == 0) revert InvalidBatch();
        if (!batch.isActive) revert BatchClosed();
        if (batch.modelVersion != modelVersion) revert StaleWrite();

        batch.isActive = false;
        batch.isClosed = true;
        emit BatchClosed(batchId);
    }

    function submitEncrypted(
        uint256 batchId,
        euint32 encryptedValue
    ) external onlyProvider whenNotPaused checkCooldown {
        Batch storage batch = batches[batchId];
        if (batch.id == 0) revert InvalidBatch();
        if (!batch.isActive) revert BatchClosed();
        if (batch.submissionCount >= batchSizeLimit) revert BatchClosed();

        _initIfNeeded(batch.encryptedAggregate);
        batch.encryptedAggregate = FHE.add(batch.encryptedAggregate, encryptedValue);
        batch.submissionCount++;

        encryptedSubmissions[msg.sender][batchId] = encryptedValue;
        emit EncryptedSubmitted(msg.sender, batchId);
    }

    function requestBatchDecryption(uint256 batchId) external whenNotPaused checkCooldown {
        Batch storage batch = batches[batchId];
        if (batch.id == 0) revert InvalidBatch();
        if (batch.isActive) revert BatchNotClosed();
        if (batch.modelVersion != modelVersion) revert StaleWrite();

        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(batch.encryptedAggregate);

        bytes32 stateHash = _hashCiphertexts(cts);
        uint256 requestId = nextRequestId++;

        decryptionContexts[requestId] = DecryptionContext({
            batchId: batchId,
            modelVersion: batch.modelVersion,
            stateHash: stateHash,
            processed: false,
            requester: msg.sender
        });

        emit DecryptionRequested(requestId, batchId, msg.sender);
        FHE.requestDecryption(cts, this.handleBatchDecryption.selector);
    }

    function handleBatchDecryption(
        uint256 requestId,
        bytes memory cleartexts,
        bytes memory proof
    ) public {
        DecryptionContext storage context = decryptionContexts[requestId];
        if (context.requester == address(0)) revert InvalidRequest();
        if (context.processed) revert InvalidState();

        Batch storage batch = batches[context.batchId];
        if (batch.id == 0) revert InvalidBatch();

        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(batch.encryptedAggregate);

        bytes32 currHash = _hashCiphertexts(cts);
        if (currHash != context.stateHash) revert InvalidState();

        try FHE.checkSignatures(requestId, cleartexts, proof) {
            uint256 result = abi.decode(cleartexts, (uint256));
            context.processed = true;
            emit DecryptionComplete(requestId, context.batchId, result);
        } catch {
            revert InvalidState();
        }
    }

    function _hashCiphertexts(bytes32[] memory cts) internal pure returns (bytes32) {
        return keccak256(abi.encode(cts, address(this)));
    }

    function _initIfNeeded(euint32 x) internal pure returns (euint32) {
        if (!FHE.isInitialized(x)) {
            x = FHE.asEuint32(0);
        }
        return x;
    }

    function _requireInitialized(euint32 x, string memory tag) internal pure {
        if (!FHE.isInitialized(x)) {
            revert NotInitialized();
        }
    }
}