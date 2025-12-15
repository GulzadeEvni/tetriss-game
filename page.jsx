"use client";
import React, { useEffect, useRef, useState } from "react";
import Script from "next/script";

const COLS = 10;
const ROWS = 20;
const BLOCK_SIZE = 30;

const MOVE_REPEAT_RATE = 150;
const ROTATE_REPEAT_RATE = 500;
const DROP_REPEAT_RATE = 100;

const SHAPES = [
  [], 
  [[1, 1, 1, 1]], 
  [[1, 1], [1, 1]], 
  [[0, 1, 0], [1, 1, 1]], 
  [[1, 0, 0], [1, 1, 1]], 
  [[0, 0, 1], [1, 1, 1]], 
  [[0, 1, 1], [1, 1, 0]], 
  [[1, 1, 0], [0, 1, 1]], 
];

const COLORS = [null, "#06b6d4", "#facc15", "#a855f7", "#f97316", "#3b82f6", "#22c55e", "#ef4444"];

export default function AiTetris() {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const nextPieceRef = useRef(null);
  const handsRef = useRef(null);
  const requestRef = useRef(null);

  // UI State
  const [gameState, setGameState] = useState("loading");
  const [score, setScore] = useState(0);
  const [handPos, setHandPos] = useState(null); 
  const [debugInfo, setDebugInfo] = useState("Başlatılıyor...");
  const [activeZone, setActiveZone] = useState("MERKEZ");

  // --- KRİTİK DÜZELTME: GameState Ref ---
  // State değişse bile MediaPipe eski değeri okuyordu. Ref her zaman günceldir.
  const gameStateRef = useRef("loading"); 
  useEffect(() => { gameStateRef.current = gameState; }, [gameState]);

  const gameData = useRef({
    grid: Array.from({ length: ROWS }, () => Array(COLS).fill(0)),
    activePiece: null,
    nextPiece: null,
    dropInterval: 1000,
    lastDropTime: 0,
    lastMoveTime: 0,
    lastRotateTime: 0,
    lastSoftDropTime: 0,
  });

  const onHandsLoaded = () => {
    if (!window.Hands) return;
    setDebugInfo("AI Hazır. Kamera açılıyor...");
    const hands = new window.Hands({
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
    });
    hands.setOptions({
      maxNumHands: 1,
      modelComplexity: 1,
      minDetectionConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    hands.onResults(onResults);
    handsRef.current = hands;
    startCameraStream();
  };

  const startCameraStream = async () => {
      try {
          const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } });
          if (videoRef.current) {
              videoRef.current.srcObject = stream;
              videoRef.current.onloadeddata = () => {
                  setDebugInfo("Kamera Aktif. Elinizi Gösterin.");
                  setGameState("ready");
                  detectionLoop();
              };
          }
      } catch (err) {
          setDebugInfo("Kamera Hatası!");
      }
  };

  const detectionLoop = async () => {
      if (videoRef.current && handsRef.current && videoRef.current.readyState === 4) {
          await handsRef.current.send({ image: videoRef.current });
      }
      requestRef.current = requestAnimationFrame(detectionLoop);
  };

  const onResults = (results) => {
    if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
      const lm = results.multiHandLandmarks[0][8];
      const x = 1 - lm.x;
      const y = lm.y;
      
      setHandPos({ x, y });
      
      // Grid Mantığı
      let action = "MERKEZ";
      if (y < 0.30) action = "DÖNDÜR";
      else if (y > 0.70) action = "İNDİR";
      else {
          if (x < 0.30) action = "SOL";
          else if (x > 0.70) action = "SAĞ";
          else action = "MERKEZ";
      }

      setActiveZone(action);
      setDebugInfo(`Algılandı: ${action} (X:${x.toFixed(2)})`); // Debug güncelleme
      
      handleInput(action); // Input'a gönder
    } else {
      setHandPos(null);
      setActiveZone("KAYIP");
    }
  };

  const handleInput = (action) => {
    // --- DÜZELTME BURADA ---
    // gameState yerine gameStateRef.current kullanıyoruz.
    if (gameStateRef.current !== "playing") return; 

    const now = Date.now();
    const data = gameData.current;
    if (!data.activePiece) return;

    if (action === "SOL") {
        if (now - data.lastMoveTime > MOVE_REPEAT_RATE) {
            movePiece(-1, 0);
            data.lastMoveTime = now;
        }
    } else if (action === "SAĞ") {
        if (now - data.lastMoveTime > MOVE_REPEAT_RATE) {
            movePiece(1, 0);
            data.lastMoveTime = now;
        }
    } else if (action === "DÖNDÜR") {
        if (now - data.lastRotateTime > ROTATE_REPEAT_RATE) {
            rotatePiece();
            data.lastRotateTime = now;
        }
    } else if (action === "İNDİR") {
        if (now - data.lastSoftDropTime > DROP_REPEAT_RATE) {
            movePiece(0, 1);
            data.lastSoftDropTime = now;
            data.lastDropTime = now; // Otomatik düşmeyi sıfırla
        }
    }
  };

  // --- OYUN FONKSİYONLARI ---
  const startGame = () => {
    gameData.current.grid = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
    setScore(0);
    spawnPiece();
    setGameState("playing"); // Bu işlem Ref'i de günceller (useEffect sayesinde)
  };

  const spawnPiece = () => {
    const randomShapeIdx = Math.floor(Math.random() * 7) + 1;
    const pieceIdx = gameData.current.nextPiece || randomShapeIdx;
    gameData.current.nextPiece = Math.floor(Math.random() * 7) + 1;

    const piece = {
        shape: SHAPES[pieceIdx],
        colorIndex: pieceIdx,
        x: Math.floor(COLS / 2) - 1,
        y: 0
    };

    if (checkCollision(piece.shape, piece.x, piece.y, gameData.current.grid)) {
        setGameState("gameover");
    } else {
        gameData.current.activePiece = piece;
    }
  };

  const movePiece = (dx, dy) => {
      const { activePiece, grid } = gameData.current;
      if (!checkCollision(activePiece.shape, activePiece.x + dx, activePiece.y + dy, grid)) {
          activePiece.x += dx;
          activePiece.y += dy;
          return true;
      }
      return false;
  };

  const rotatePiece = () => {
      const { activePiece, grid } = gameData.current;
      const rotated = activePiece.shape[0].map((_, index) => activePiece.shape.map(row => row[index]).reverse());
      let offset = 0;
      if (activePiece.x < 0) offset = 1;
      else if (activePiece.x + rotated[0].length > COLS) offset = -1;

      if (!checkCollision(rotated, activePiece.x + offset, activePiece.y, grid)) {
          activePiece.shape = rotated;
          activePiece.x += offset;
      }
  };

  const checkCollision = (shape, x, y, grid) => {
    for (let row = 0; row < shape.length; row++) {
        for (let col = 0; col < shape[row].length; col++) {
            if (shape[row][col] !== 0) {
                const newY = y + row;
                const newX = x + col;
                if (newX < 0 || newX >= COLS || newY >= ROWS || (newY >= 0 && grid[newY][newX] !== 0)) {
                    return true;
                }
            }
        }
    }
    return false;
  };

  const mergePiece = () => {
      const { activePiece, grid } = gameData.current;
      activePiece.shape.forEach((row, dy) => {
          row.forEach((value, dx) => {
              if (value !== 0) {
                  if (activePiece.y + dy >= 0 && activePiece.y + dy < ROWS) {
                    grid[activePiece.y + dy][activePiece.x + dx] = activePiece.colorIndex;
                  }
              }
          });
      });
      clearRows();
      spawnPiece();
  };

  const clearRows = () => {
      const { grid } = gameData.current;
      let rowsCleared = 0;
      for (let y = ROWS - 1; y >= 0; y--) {
          if (grid[y].every(cell => cell !== 0)) {
              grid.splice(y, 1);
              grid.unshift(Array(COLS).fill(0));
              rowsCleared++;
              y++;
          }
      }
      if (rowsCleared > 0) {
          setScore(p => p + rowsCleared * 100 * rowsCleared);
      }
  };

  // --- RENDER ---
  useEffect(() => {
    let animId;
    const loop = () => {
        // Render her zaman çalışsın, oyun oynamıyorsak bile grid görünsün
        if (gameStateRef.current === "playing") {
            const now = Date.now();
            const data = gameData.current;
            if (now - data.lastDropTime > data.dropInterval) {
                if (data.activePiece) {
                    if (!movePiece(0, 1)) mergePiece();
                }
                data.lastDropTime = now;
            }
        }
        draw();
        animId = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(animId);
  }, []); // Bağımlılık dizisi boş, loop bir kere başlar ve Ref üzerinden kontrol eder

  const draw = () => {
      const ctx = canvasRef.current?.getContext("2d");
      if (!ctx) return;
      const { grid, activePiece } = gameData.current;

      ctx.fillStyle = "#0f172a";
      ctx.fillRect(0, 0, COLS * BLOCK_SIZE, ROWS * BLOCK_SIZE);
      
      // Grid
      ctx.strokeStyle = "#1e293b"; ctx.lineWidth = 1;
      for(let i=0; i<=COLS; i++) { ctx.beginPath(); ctx.moveTo(i*BLOCK_SIZE, 0); ctx.lineTo(i*BLOCK_SIZE, ROWS*BLOCK_SIZE); ctx.stroke(); }
      for(let i=0; i<=ROWS; i++) { ctx.beginPath(); ctx.moveTo(0, i*BLOCK_SIZE); ctx.lineTo(COLS*BLOCK_SIZE, i*BLOCK_SIZE); ctx.stroke(); }

      // Bloklar
      for (let y = 0; y < ROWS; y++) {
          for (let x = 0; x < COLS; x++) {
              if (grid[y][x] !== 0) drawBlock(ctx, x, y, COLORS[grid[y][x]]);
          }
      }

      // Aktif Parça
      if (activePiece && gameStateRef.current === "playing") { // Sadece oynarken çiz
          let ghostY = activePiece.y;
          while (!checkCollision(activePiece.shape, activePiece.x, ghostY + 1, grid)) { ghostY++; }
          activePiece.shape.forEach((row, dy) => {
            row.forEach((value, dx) => {
                if (value !== 0) {
                    ctx.strokeStyle = "rgba(255,255,255,0.2)";
                    ctx.strokeRect((activePiece.x + dx) * BLOCK_SIZE, (ghostY + dy) * BLOCK_SIZE, BLOCK_SIZE, BLOCK_SIZE);
                }
            });
          });
          activePiece.shape.forEach((row, dy) => {
              row.forEach((value, dx) => {
                  if (value !== 0) drawBlock(ctx, activePiece.x + dx, activePiece.y + dy, COLORS[activePiece.colorIndex]);
              }
          )});
      }
  };

  const drawBlock = (ctx, x, y, color) => {
      const px = x * BLOCK_SIZE;
      const py = y * BLOCK_SIZE;
      ctx.fillStyle = color;
      ctx.fillRect(px + 1, py + 1, BLOCK_SIZE - 2, BLOCK_SIZE - 2);
  };
  
  // Next Piece Render
  useEffect(() => {
     const ctx = nextPieceRef.current?.getContext("2d");
     if(!ctx || !gameData.current.nextPiece) return;
     ctx.clearRect(0,0, 80, 80);
     const shape = SHAPES[gameData.current.nextPiece];
     const color = COLORS[gameData.current.nextPiece];
     const offX = (4 - shape[0].length) * 10; 
     const offY = (4 - shape.length) * 10;
     shape.forEach((row, dy) => {
        row.forEach((val, dx) => {
            if(val !== 0) {
                ctx.fillStyle = color;
                ctx.fillRect(offX + dx * 20, offY + dy * 20, 18, 18);
            }
        });
     });
  }, [score, gameState]);

  // Zone Helper
  const getZoneColor = (zoneName) => activeZone === zoneName ? "rgba(6, 182, 212, 0.6)" : "rgba(255,255,255,0.05)";

  return (
    <div className="min-h-screen bg-slate-900 text-white flex flex-col items-center justify-center p-4 font-sans">
      <Script src="https://cdn.jsdelivr.net/npm/@mediapipe/camera_utils/camera_utils.js" />
      <Script src="https://cdn.jsdelivr.net/npm/@mediapipe/control_utils/control_utils.js" />
      <Script src="https://cdn.jsdelivr.net/npm/@mediapipe/drawing_utils/drawing_utils.js" />
      <Script src="https://cdn.jsdelivr.net/npm/@mediapipe/hands/hands.js" onLoad={onHandsLoaded} />

      <h1 className="text-4xl font-black mb-4 bg-gradient-to-r from-cyan-400 to-blue-500 bg-clip-text text-transparent">AI TETRIS</h1>

      {/* DEBUG BAR */}
      <div className="bg-slate-800 text-cyan-400 px-4 py-2 rounded mb-4 font-mono text-sm w-full max-w-4xl border border-cyan-900/50 flex justify-between">
          <span>DURUM: {debugInfo}</span>
          <span className="font-bold text-white">{gameState === "playing" ? "OYUN AKTİF" : "BEKLİYOR"}</span>
      </div>

      <div className="flex flex-col lg:flex-row gap-8">
        {/* OYUN ALANI */}
        <div className="relative border-4 border-slate-700 bg-black rounded shadow-2xl">
            <canvas ref={canvasRef} width={COLS * BLOCK_SIZE} height={ROWS * BLOCK_SIZE} />
            {gameState === "gameover" && (
                <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center z-50">
                    <h2 className="text-4xl font-bold text-red-500 mb-4">OYUN BİTTİ</h2>
                    <button onClick={startGame} className="bg-white text-black px-6 py-2 rounded font-bold">TEKRAR</button>
                </div>
            )}
        </div>

        {/* KONTROL */}
        <div className="flex flex-col gap-4 w-80">
            <div className="flex gap-2">
                <div className="flex-1 bg-slate-800 p-3 rounded border border-slate-700">
                    <div className="text-xs text-slate-400 font-bold">SKOR</div>
                    <div className="text-2xl font-mono text-cyan-400">{score}</div>
                </div>
                <div className="bg-slate-800 p-3 rounded border border-slate-700 flex flex-col items-center">
                    <div className="text-[10px] text-slate-400 font-bold mb-1">SONRAKİ</div>
                    <canvas ref={nextPieceRef} width={80} height={80} />
                </div>
            </div>

            <div className="relative bg-black rounded overflow-hidden border border-slate-600 aspect-video shadow-lg">
                <video ref={videoRef} className="absolute inset-0 w-full h-full object-cover transform scale-x-[-1] opacity-60" playsInline muted autoPlay />
                
                {/* 3x3 IZGARA */}
                <div className="absolute inset-0 grid grid-rows-[30%_40%_30%] pointer-events-none">
                    <div className="border-b-2 border-white/30 flex justify-center pt-2 transition-colors duration-200" style={{backgroundColor: getZoneColor("DÖNDÜR")}}>
                        <span className="bg-black/50 text-xs px-1 rounded h-fit text-purple-200 font-bold">DÖNDÜR</span>
                    </div>
                    <div className="grid grid-cols-[30%_40%_30%] h-full">
                        <div className="border-r-2 border-white/30 flex items-center justify-start pl-2 transition-colors duration-200" style={{backgroundColor: getZoneColor("SOL")}}>
                            <span className="bg-black/50 text-xs px-1 rounded -rotate-90 text-cyan-200 font-bold">SOL</span>
                        </div>
                        <div className="flex items-center justify-center border-x-2 border-white/10" style={{backgroundColor: getZoneColor("MERKEZ")}}>
                             <div className={`w-2 h-2 bg-white rounded-full ${activeZone === "MERKEZ" ? "scale-150" : ""}`}></div>
                        </div>
                        <div className="border-l-2 border-white/30 flex items-center justify-end pr-2 transition-colors duration-200" style={{backgroundColor: getZoneColor("SAĞ")}}>
                            <span className="bg-black/50 text-xs px-1 rounded rotate-90 text-cyan-200 font-bold">SAĞ</span>
                        </div>
                    </div>
                    <div className="border-t-2 border-white/30 flex justify-center items-end pb-2 transition-colors duration-200" style={{backgroundColor: getZoneColor("İNDİR")}}>
                        <span className="bg-black/50 text-xs px-1 rounded text-red-200 font-bold">İNDİR</span>
                    </div>
                </div>

                {handPos && (
                    <div className="absolute w-4 h-4 bg-yellow-400 rounded-full border-2 border-white z-20 transition-all duration-75 shadow-[0_0_10px_yellow]"
                        style={{ left: `${handPos.x * 100}%`, top: `${handPos.y * 100}%`, transform: "translate(-50%, -50%)" }}
                    />
                )}

                {gameState === "ready" && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/60 z-50">
                        <button onClick={startGame} className="bg-blue-600 text-white px-8 py-3 rounded-full font-bold shadow-lg animate-bounce">
                            BAŞLAT
                        </button>
                    </div>
                )}
            </div>
        </div>
      </div>
    </div>
  );
}
