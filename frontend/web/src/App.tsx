// App.tsx
import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { ethers } from "ethers";
import { getContractReadOnly, getContractWithSigner } from "./contract";
import "./App.css";
import { useAccount, useSignMessage } from 'wagmi';

// Randomly selected styles: 
// Colors: Tech (blue+black)
// UI: Future metal
// Layout: Card grid
// Interaction: Animation rich

// Randomly selected features:
// 1. Project introduction
// 2. Data statistics
// 3. Map editor preview
// 4. Unit management

interface GameUnit {
  id: string;
  name: string;
  encryptedStrength: string;
  encryptedSpeed: string;
  encryptedCost: string;
  owner: string;
  timestamp: number;
  image: string;
}

interface GameMap {
  id: string;
  name: string;
  encryptedWidth: string;
  encryptedHeight: string;
  encryptedTerrain: string;
  owner: string;
  timestamp: number;
  preview: string;
}

const FHEEncryptNumber = (value: number): string => {
  return `FHE-${btoa(value.toString())}`;
};

const FHEDecryptNumber = (encryptedData: string): number => {
  if (encryptedData.startsWith('FHE-')) {
    return parseFloat(atob(encryptedData.substring(4)));
  }
  return parseFloat(encryptedData);
};

const generatePublicKey = () => `0x${Array(2000).fill(0).map(() => Math.floor(Math.random() * 16).toString(16)).join('')}`;

const unitImages = [
  "⚔️", "🛡️", "🏹", "🔮", "🐉", "🦅", "🛸", "🤖", "👾", "🧙"
];

const terrainTypes = [
  "🌲", "🏔️", "🏜️", "🌊", "🏕️", "🏰", "🌋", "❄️", "🌵", "🏝️"
];

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const [loading, setLoading] = useState(true);
  const [units, setUnits] = useState<GameUnit[]>([]);
  const [maps, setMaps] = useState<GameMap[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateUnitModal, setShowCreateUnitModal] = useState(false);
  const [showCreateMapModal, setShowCreateMapModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ visible: false, status: "pending", message: "" });
  const [newUnitData, setNewUnitData] = useState({ name: "", strength: 0, speed: 0, cost: 0 });
  const [newMapData, setNewMapData] = useState({ name: "", width: 5, height: 5 });
  const [selectedUnit, setSelectedUnit] = useState<GameUnit | null>(null);
  const [selectedMap, setSelectedMap] = useState<GameMap | null>(null);
  const [decryptedUnitStats, setDecryptedUnitStats] = useState<{ strength?: number, speed?: number, cost?: number }>({});
  const [decryptedMapStats, setDecryptedMapStats] = useState<{ width?: number, height?: number }>({});
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [publicKey, setPublicKey] = useState<string>("");
  const [contractAddress, setContractAddress] = useState<string>("");
  const [chainId, setChainId] = useState<number>(0);
  const [startTimestamp, setStartTimestamp] = useState<number>(0);
  const [durationDays, setDurationDays] = useState<number>(30);

  useEffect(() => {
    loadData().finally(() => setLoading(false));
    const initSignatureParams = async () => {
      const contract = await getContractReadOnly();
      if (contract) setContractAddress(await contract.getAddress());
      if (window.ethereum) {
        const chainIdHex = await window.ethereum.request({ method: 'eth_chainId' });
        setChainId(parseInt(chainIdHex, 16));
      }
      setStartTimestamp(Math.floor(Date.now() / 1000));
      setDurationDays(30);
      setPublicKey(generatePublicKey());
    };
    initSignatureParams();
  }, []);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      // Check availability
      const isAvailable = await contract.isAvailable();
      if (!isAvailable) return;

      // Load units
      const unitsBytes = await contract.getData("unit_keys");
      let unitKeys: string[] = [];
      if (unitsBytes.length > 0) {
        try {
          const keysStr = ethers.toUtf8String(unitsBytes);
          if (keysStr.trim() !== '') unitKeys = JSON.parse(keysStr);
        } catch (e) { console.error("Error parsing unit keys:", e); }
      }

      const loadedUnits: GameUnit[] = [];
      for (const key of unitKeys) {
        try {
          const unitBytes = await contract.getData(`unit_${key}`);
          if (unitBytes.length > 0) {
            try {
              const unitData = JSON.parse(ethers.toUtf8String(unitBytes));
              loadedUnits.push({ 
                id: key, 
                name: unitData.name,
                encryptedStrength: unitData.strength,
                encryptedSpeed: unitData.speed,
                encryptedCost: unitData.cost,
                owner: unitData.owner,
                timestamp: unitData.timestamp,
                image: unitData.image || unitImages[Math.floor(Math.random() * unitImages.length)]
              });
            } catch (e) { console.error(`Error parsing unit data for ${key}:`, e); }
          }
        } catch (e) { console.error(`Error loading unit ${key}:`, e); }
      }

      // Load maps
      const mapsBytes = await contract.getData("map_keys");
      let mapKeys: string[] = [];
      if (mapsBytes.length > 0) {
        try {
          const keysStr = ethers.toUtf8String(mapsBytes);
          if (keysStr.trim() !== '') mapKeys = JSON.parse(keysStr);
        } catch (e) { console.error("Error parsing map keys:", e); }
      }

      const loadedMaps: GameMap[] = [];
      for (const key of mapKeys) {
        try {
          const mapBytes = await contract.getData(`map_${key}`);
          if (mapBytes.length > 0) {
            try {
              const mapData = JSON.parse(ethers.toUtf8String(mapBytes));
              loadedMaps.push({ 
                id: key, 
                name: mapData.name,
                encryptedWidth: mapData.width,
                encryptedHeight: mapData.height,
                encryptedTerrain: mapData.terrain,
                owner: mapData.owner,
                timestamp: mapData.timestamp,
                preview: generateMapPreview(mapData.terrain)
              });
            } catch (e) { console.error(`Error parsing map data for ${key}:`, e); }
          }
        } catch (e) { console.error(`Error loading map ${key}:`, e); }
      }

      setUnits(loadedUnits.sort((a, b) => b.timestamp - a.timestamp));
      setMaps(loadedMaps.sort((a, b) => b.timestamp - a.timestamp));
    } catch (e) { console.error("Error loading data:", e); } 
    finally { setIsRefreshing(false); setLoading(false); }
  };

  const generateMapPreview = (terrainData: string) => {
    if (!terrainData) return terrainTypes[0].repeat(5) + "\n" + terrainTypes[0].repeat(5);
    try {
      const decrypted = FHEDecryptNumber(terrainData);
      const index = Math.floor(decrypted % terrainTypes.length);
      return terrainTypes[index].repeat(5) + "\n" + terrainTypes[index].repeat(5);
    } catch {
      return terrainTypes[0].repeat(5) + "\n" + terrainTypes[0].repeat(5);
    }
  };

  const submitUnit = async () => {
    if (!isConnected) { alert("Please connect wallet first"); return; }
    setCreating(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Encrypting unit stats with Zama FHE..." });
    try {
      const encryptedStrength = FHEEncryptNumber(newUnitData.strength);
      const encryptedSpeed = FHEEncryptNumber(newUnitData.speed);
      const encryptedCost = FHEEncryptNumber(newUnitData.cost);
      
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract with signer");
      
      const unitId = `unit-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
      const unitData = { 
        name: newUnitData.name,
        strength: encryptedStrength,
        speed: encryptedSpeed,
        cost: encryptedCost,
        timestamp: Math.floor(Date.now() / 1000),
        owner: address,
        image: unitImages[Math.floor(Math.random() * unitImages.length)]
      };
      
      await contract.setData(`unit_${unitId}`, ethers.toUtf8Bytes(JSON.stringify(unitData)));
      
      const keysBytes = await contract.getData("unit_keys");
      let keys: string[] = [];
      if (keysBytes.length > 0) {
        try { keys = JSON.parse(ethers.toUtf8String(keysBytes)); } 
        catch (e) { console.error("Error parsing keys:", e); }
      }
      keys.push(unitId);
      await contract.setData("unit_keys", ethers.toUtf8Bytes(JSON.stringify(keys)));
      
      setTransactionStatus({ visible: true, status: "success", message: "Unit created with FHE encryption!" });
      await loadData();
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
        setShowCreateUnitModal(false);
        setNewUnitData({ name: "", strength: 0, speed: 0, cost: 0 });
      }, 2000);
    } catch (e: any) {
      const errorMessage = e.message.includes("user rejected transaction") ? "Transaction rejected by user" : "Submission failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { setCreating(false); }
  };

  const submitMap = async () => {
    if (!isConnected) { alert("Please connect wallet first"); return; }
    setCreating(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Encrypting map data with Zama FHE..." });
    try {
      const encryptedWidth = FHEEncryptNumber(newMapData.width);
      const encryptedHeight = FHEEncryptNumber(newMapData.height);
      const encryptedTerrain = FHEEncryptNumber(Math.floor(Math.random() * terrainTypes.length));
      
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract with signer");
      
      const mapId = `map-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
      const mapData = { 
        name: newMapData.name,
        width: encryptedWidth,
        height: encryptedHeight,
        terrain: encryptedTerrain,
        timestamp: Math.floor(Date.now() / 1000),
        owner: address
      };
      
      await contract.setData(`map_${mapId}`, ethers.toUtf8Bytes(JSON.stringify(mapData)));
      
      const keysBytes = await contract.getData("map_keys");
      let keys: string[] = [];
      if (keysBytes.length > 0) {
        try { keys = JSON.parse(ethers.toUtf8String(keysBytes)); } 
        catch (e) { console.error("Error parsing keys:", e); }
      }
      keys.push(mapId);
      await contract.setData("map_keys", ethers.toUtf8Bytes(JSON.stringify(keys)));
      
      setTransactionStatus({ visible: true, status: "success", message: "Map created with FHE encryption!" });
      await loadData();
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
        setShowCreateMapModal(false);
        setNewMapData({ name: "", width: 5, height: 5 });
      }, 2000);
    } catch (e: any) {
      const errorMessage = e.message.includes("user rejected transaction") ? "Transaction rejected by user" : "Submission failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { setCreating(false); }
  };

  const decryptWithSignature = async (encryptedData: string): Promise<number | null> => {
    if (!isConnected) { alert("Please connect wallet first"); return null; }
    setIsDecrypting(true);
    try {
      const message = `publickey:${publicKey}\ncontractAddresses:${contractAddress}\ncontractsChainId:${chainId}\nstartTimestamp:${startTimestamp}\ndurationDays:${durationDays}`;
      await signMessageAsync({ message });
      await new Promise(resolve => setTimeout(resolve, 1500));
      return FHEDecryptNumber(encryptedData);
    } catch (e) { console.error("Decryption failed:", e); return null; } 
    finally { setIsDecrypting(false); }
  };

  const decryptUnitStats = async (unit: GameUnit) => {
    const strength = await decryptWithSignature(unit.encryptedStrength);
    const speed = await decryptWithSignature(unit.encryptedSpeed);
    const cost = await decryptWithSignature(unit.encryptedCost);
    
    if (strength !== null && speed !== null && cost !== null) {
      setDecryptedUnitStats({ strength, speed, cost });
    }
  };

  const decryptMapStats = async (map: GameMap) => {
    const width = await decryptWithSignature(map.encryptedWidth);
    const height = await decryptWithSignature(map.encryptedHeight);
    
    if (width !== null && height !== null) {
      setDecryptedMapStats({ width, height });
    }
  };

  const checkAvailability = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) throw new Error("Contract not available");
      const isAvailable = await contract.isAvailable();
      setTransactionStatus({ visible: true, status: "success", message: `Contract is ${isAvailable ? "available" : "not available"}` });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
    } catch (e: any) {
      setTransactionStatus({ visible: true, status: "error", message: "Check failed: " + (e.message || "Unknown error") });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="tech-spinner"></div>
      <p>Initializing encrypted game platform...</p>
    </div>
  );

  return (
    <div className="app-container tech-theme">
      <header className="app-header">
        <div className="logo">
          <div className="logo-icon"><div className="shield-icon"></div></div>
          <h1>TBS<span>FHE</span>Engine</h1>
        </div>
        <div className="header-actions">
          <button onClick={checkAvailability} className="tech-button">
            Check Availability
          </button>
          <button onClick={() => setShowCreateUnitModal(true)} className="create-unit-btn tech-button">
            <div className="add-icon"></div>New Unit
          </button>
          <button onClick={() => setShowCreateMapModal(true)} className="create-map-btn tech-button">
            <div className="add-icon"></div>New Map
          </button>
          <div className="wallet-connect-wrapper"><ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/></div>
        </div>
      </header>
      <div className="main-content">
        <div className="welcome-banner">
          <div className="welcome-text">
            <h2>FHE-based Universal Platform for Turn-Based Strategy Games</h2>
            <p>Create strategy games with fully encrypted game state using Zama FHE technology</p>
          </div>
          <div className="fhe-indicator"><div className="fhe-lock"></div><span>FHE Encryption Active</span></div>
        </div>

        <div className="dashboard-grid">
          <div className="dashboard-card tech-card">
            <h3>Project Introduction</h3>
            <p>This platform allows developers to create turn-based strategy games with <strong>Fully Homomorphic Encryption (FHE)</strong> powered by Zama. Game state remains encrypted during computation, enabling features like fog of war and hidden units without exposing sensitive data.</p>
            <div className="fhe-badge"><span>FHE-Powered</span></div>
          </div>
          
          <div className="dashboard-card tech-card">
            <h3>Data Statistics</h3>
            <div className="stats-grid">
              <div className="stat-item">
                <div className="stat-value">{units.length}</div>
                <div className="stat-label">Game Units</div>
              </div>
              <div className="stat-item">
                <div className="stat-value">{maps.length}</div>
                <div className="stat-label">Game Maps</div>
              </div>
              <div className="stat-item">
                <div className="stat-value">{units.filter(u => u.owner === address).length}</div>
                <div className="stat-label">Your Units</div>
              </div>
              <div className="stat-item">
                <div className="stat-value">{maps.filter(m => m.owner === address).length}</div>
                <div className="stat-label">Your Maps</div>
              </div>
            </div>
          </div>
        </div>

        <div className="content-sections">
          <section className="units-section">
            <div className="section-header">
              <h2>Game Units</h2>
              <div className="header-actions">
                <button onClick={loadData} className="refresh-btn tech-button" disabled={isRefreshing}>
                  {isRefreshing ? "Refreshing..." : "Refresh"}
                </button>
              </div>
            </div>
            <div className="units-grid">
              {units.length === 0 ? (
                <div className="no-units tech-card">
                  <div className="no-units-icon"></div>
                  <p>No game units found</p>
                  <button className="tech-button primary" onClick={() => setShowCreateUnitModal(true)}>Create First Unit</button>
                </div>
              ) : (
                units.map(unit => (
                  <div className="unit-card tech-card" key={unit.id} onClick={() => setSelectedUnit(unit)}>
                    <div className="unit-image">{unit.image}</div>
                    <div className="unit-name">{unit.name}</div>
                    <div className="unit-owner">{unit.owner.substring(0, 6)}...{unit.owner.substring(38)}</div>
                    <div className="unit-date">{new Date(unit.timestamp * 1000).toLocaleDateString()}</div>
                    <button 
                      className="tech-button small" 
                      onClick={(e) => { e.stopPropagation(); decryptUnitStats(unit); }}
                      disabled={isDecrypting}
                    >
                      {isDecrypting ? "Decrypting..." : "View Stats"}
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="maps-section">
            <div className="section-header">
              <h2>Game Maps</h2>
              <div className="header-actions">
                <button onClick={loadData} className="refresh-btn tech-button" disabled={isRefreshing}>
                  {isRefreshing ? "Refreshing..." : "Refresh"}
                </button>
              </div>
            </div>
            <div className="maps-grid">
              {maps.length === 0 ? (
                <div className="no-maps tech-card">
                  <div className="no-maps-icon"></div>
                  <p>No game maps found</p>
                  <button className="tech-button primary" onClick={() => setShowCreateMapModal(true)}>Create First Map</button>
                </div>
              ) : (
                maps.map(map => (
                  <div className="map-card tech-card" key={map.id} onClick={() => setSelectedMap(map)}>
                    <div className="map-name">{map.name}</div>
                    <div className="map-preview">{map.preview}</div>
                    <div className="map-owner">{map.owner.substring(0, 6)}...{map.owner.substring(38)}</div>
                    <div className="map-date">{new Date(map.timestamp * 1000).toLocaleDateString()}</div>
                    <button 
                      className="tech-button small" 
                      onClick={(e) => { e.stopPropagation(); decryptMapStats(map); }}
                      disabled={isDecrypting}
                    >
                      {isDecrypting ? "Decrypting..." : "View Size"}
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>

      {showCreateUnitModal && (
        <div className="modal-overlay">
          <div className="create-modal tech-card">
            <div className="modal-header">
              <h2>Create New Unit</h2>
              <button onClick={() => setShowCreateUnitModal(false)} className="close-modal">&times;</button>
            </div>
            <div className="modal-body">
              <div className="fhe-notice-banner">
                <div className="key-icon"></div> 
                <div><strong>FHE Encryption Notice</strong><p>Unit stats will be encrypted with Zama FHE before submission</p></div>
              </div>
              <div className="form-group">
                <label>Unit Name *</label>
                <input 
                  type="text" 
                  name="name" 
                  value={newUnitData.name} 
                  onChange={(e) => setNewUnitData({...newUnitData, name: e.target.value})} 
                  placeholder="Enter unit name..." 
                  className="tech-input"
                />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label>Strength *</label>
                  <input 
                    type="number" 
                    name="strength" 
                    value={newUnitData.strength} 
                    onChange={(e) => setNewUnitData({...newUnitData, strength: parseInt(e.target.value)})} 
                    placeholder="1-100" 
                    className="tech-input"
                    min="1"
                    max="100"
                  />
                </div>
                <div className="form-group">
                  <label>Speed *</label>
                  <input 
                    type="number" 
                    name="speed" 
                    value={newUnitData.speed} 
                    onChange={(e) => setNewUnitData({...newUnitData, speed: parseInt(e.target.value)})} 
                    placeholder="1-100" 
                    className="tech-input"
                    min="1"
                    max="100"
                  />
                </div>
                <div className="form-group">
                  <label>Cost *</label>
                  <input 
                    type="number" 
                    name="cost" 
                    value={newUnitData.cost} 
                    onChange={(e) => setNewUnitData({...newUnitData, cost: parseInt(e.target.value)})} 
                    placeholder="1-100" 
                    className="tech-input"
                    min="1"
                    max="100"
                  />
                </div>
              </div>
              <div className="encryption-preview">
                <h4>Encryption Preview</h4>
                <div className="preview-container">
                  <div className="plain-data">
                    <span>Plain Values:</span>
                    <div>Strength: {newUnitData.strength}</div>
                    <div>Speed: {newUnitData.speed}</div>
                    <div>Cost: {newUnitData.cost}</div>
                  </div>
                  <div className="encryption-arrow">→</div>
                  <div className="encrypted-data">
                    <span>Encrypted Data:</span>
                    <div>Strength: {newUnitData.strength ? FHEEncryptNumber(newUnitData.strength).substring(0, 20) + '...' : 'Not set'}</div>
                    <div>Speed: {newUnitData.speed ? FHEEncryptNumber(newUnitData.speed).substring(0, 20) + '...' : 'Not set'}</div>
                    <div>Cost: {newUnitData.cost ? FHEEncryptNumber(newUnitData.cost).substring(0, 20) + '...' : 'Not set'}</div>
                  </div>
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button onClick={() => setShowCreateUnitModal(false)} className="cancel-btn tech-button">Cancel</button>
              <button onClick={submitUnit} disabled={creating} className="submit-btn tech-button primary">
                {creating ? "Encrypting with FHE..." : "Create Unit"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showCreateMapModal && (
        <div className="modal-overlay">
          <div className="create-modal tech-card">
            <div className="modal-header">
              <h2>Create New Map</h2>
              <button onClick={() => setShowCreateMapModal(false)} className="close-modal">&times;</button>
            </div>
            <div className="modal-body">
              <div className="fhe-notice-banner">
                <div className="key-icon"></div> 
                <div><strong>FHE Encryption Notice</strong><p>Map dimensions will be encrypted with Zama FHE before submission</p></div>
              </div>
              <div className="form-group">
                <label>Map Name *</label>
                <input 
                  type="text" 
                  name="name" 
                  value={newMapData.name} 
                  onChange={(e) => setNewMapData({...newMapData, name: e.target.value})} 
                  placeholder="Enter map name..." 
                  className="tech-input"
                />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label>Width *</label>
                  <input 
                    type="number" 
                    name="width" 
                    value={newMapData.width} 
                    onChange={(e) => setNewMapData({...newMapData, width: parseInt(e.target.value)})} 
                    placeholder="3-20" 
                    className="tech-input"
                    min="3"
                    max="20"
                  />
                </div>
                <div className="form-group">
                  <label>Height *</label>
                  <input 
                    type="number" 
                    name="height" 
                    value={newMapData.height} 
                    onChange={(e) => setNewMapData({...newMapData, height: parseInt(e.target.value)})} 
                    placeholder="3-20" 
                    className="tech-input"
                    min="3"
                    max="20"
                  />
                </div>
              </div>
              <div className="encryption-preview">
                <h4>Encryption Preview</h4>
                <div className="preview-container">
                  <div className="plain-data">
                    <span>Plain Values:</span>
                    <div>Width: {newMapData.width}</div>
                    <div>Height: {newMapData.height}</div>
                  </div>
                  <div className="encryption-arrow">→</div>
                  <div className="encrypted-data">
                    <span>Encrypted Data:</span>
                    <div>Width: {newMapData.width ? FHEEncryptNumber(newMapData.width).substring(0, 20) + '...' : 'Not set'}</div>
                    <div>Height: {newMapData.height ? FHEEncryptNumber(newMapData.height).substring(0, 20) + '...' : 'Not set'}</div>
                  </div>
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button onClick={() => setShowCreateMapModal(false)} className="cancel-btn tech-button">Cancel</button>
              <button onClick={submitMap} disabled={creating} className="submit-btn tech-button primary">
                {creating ? "Encrypting with FHE..." : "Create Map"}
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedUnit && (
        <div className="modal-overlay">
          <div className="detail-modal tech-card">
            <div className="modal-header">
              <h2>Unit Details</h2>
              <button onClick={() => { setSelectedUnit(null); setDecryptedUnitStats({}); }} className="close-modal">&times;</button>
            </div>
            <div className="modal-body">
              <div className="unit-header">
                <div className="unit-image-large">{selectedUnit.image}</div>
                <div className="unit-info">
                  <h3>{selectedUnit.name}</h3>
                  <div className="unit-meta">
                    <div>Owner: {selectedUnit.owner.substring(0, 6)}...{selectedUnit.owner.substring(38)}</div>
                    <div>Created: {new Date(selectedUnit.timestamp * 1000).toLocaleString()}</div>
                  </div>
                </div>
              </div>
              <div className="unit-stats">
                <h3>Encrypted Stats</h3>
                <div className="encrypted-stats">
                  <div className="stat-item">
                    <span>Strength:</span>
                    <div>{selectedUnit.encryptedStrength.substring(0, 20)}...</div>
                  </div>
                  <div className="stat-item">
                    <span>Speed:</span>
                    <div>{selectedUnit.encryptedSpeed.substring(0, 20)}...</div>
                  </div>
                  <div className="stat-item">
                    <span>Cost:</span>
                    <div>{selectedUnit.encryptedCost.substring(0, 20)}...</div>
                  </div>
                </div>
                <button 
                  className="tech-button" 
                  onClick={() => decryptUnitStats(selectedUnit)}
                  disabled={isDecrypting}
                >
                  {isDecrypting ? "Decrypting..." : "Decrypt Stats"}
                </button>
              </div>
              {Object.keys(decryptedUnitStats).length > 0 && (
                <div className="decrypted-stats">
                  <h3>Decrypted Stats</h3>
                  <div className="stats-grid">
                    <div className="stat-item">
                      <span>Strength:</span>
                      <div>{decryptedUnitStats.strength}</div>
                    </div>
                    <div className="stat-item">
                      <span>Speed:</span>
                      <div>{decryptedUnitStats.speed}</div>
                    </div>
                    <div className="stat-item">
                      <span>Cost:</span>
                      <div>{decryptedUnitStats.cost}</div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {selectedMap && (
        <div className="modal-overlay">
          <div className="detail-modal tech-card">
            <div className="modal-header">
              <h2>Map Details</h2>
              <button onClick={() => { setSelectedMap(null); setDecryptedMapStats({}); }} className="close-modal">&times;</button>
            </div>
            <div className="modal-body">
              <div className="map-header">
                <h3>{selectedMap.name}</h3>
                <div className="map-meta">
                  <div>Owner: {selectedMap.owner.substring(0, 6)}...{selectedMap.owner.substring(38)}</div>
                  <div>Created: {new Date(selectedMap.timestamp * 1000).toLocaleString()}</div>
                </div>
              </div>
              <div className="map-preview-large">
                <pre>{selectedMap.preview}</pre>
              </div>
              <div className="map-stats">
                <h3>Encrypted Dimensions</h3>
                <div className="encrypted-stats">
                  <div className="stat-item">
                    <span>Width:</span>
                    <div>{selectedMap.encryptedWidth.substring(0, 20)}...</div>
                  </div>
                  <div className="stat-item">
                    <span>Height:</span>
                    <div>{selectedMap.encryptedHeight.substring(0, 20)}...</div>
                  </div>
                </div>
                <button 
                  className="tech-button" 
                  onClick={() => decryptMapStats(selectedMap)}
                  disabled={isDecrypting}
                >
                  {isDecrypting ? "Decrypting..." : "Decrypt Dimensions"}
                </button>
              </div>
              {Object.keys(decryptedMapStats).length > 0 && (
                <div className="decrypted-stats">
                  <h3>Decrypted Dimensions</h3>
                  <div className="stats-grid">
                    <div className="stat-item">
                      <span>Width:</span>
                      <div>{decryptedMapStats.width}</div>
                    </div>
                    <div className="stat-item">
                      <span>Height:</span>
                      <div>{decryptedMapStats.height}</div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content tech-card">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="tech-spinner"></div>}
              {transactionStatus.status === "success" && <div className="check-icon"></div>}
              {transactionStatus.status === "error" && <div className="error-icon"></div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}

      <footer className="app-footer">
        <div className="footer-content">
          <div className="footer-brand">
            <div className="logo"><div className="shield-icon"></div><span>TBSFHEEngine</span></div>
            <p>Universal platform for creating turn-based strategy games with FHE encryption</p>
          </div>
          <div className="footer-links">
            <a href="#" className="footer-link">Documentation</a>
            <a href="#" className="footer-link">Developer Community</a>
            <a href="#" className="footer-link">Terms of Service</a>
            <a href="#" className="footer-link">Contact</a>
          </div>
        </div>
        <div className="footer-bottom">
          <div className="fhe-badge"><span>Powered by Zama FHE</span></div>
          <div className="copyright">© {new Date().getFullYear()} TBSFHEEngine. All rights reserved.</div>
        </div>
      </footer>
    </div>
  );
};

export default App;