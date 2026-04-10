import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Chessboard } from 'react-chessboard';
import { Chess } from 'chess.js';

const API_URL = import.meta.env.VITE_API_URL || '';

export default function App() {
    const [game, setGame] = useState(null);
    const [gameState, setGameState] = useState(null);
    const [visitorName, setVisitorName] = useState('');
    const [visitorEmail, setVisitorEmail] = useState('');
    const [nameSubmitted, setNameSubmitted] = useState(false);
    const [moveMessage, setMoveMessage] = useState('');
    const [loading, setLoading] = useState(true);
    const [error] = useState(null);
    const [adminToken, setAdminToken] = useState('');
    const [resetStatus, setResetStatus] = useState('');
    const pollRef = useRef(null);

    const fetchState = useCallback(async () => {
        try {
            const res = await fetch(`${API_URL}/game`);
            const data = await res.json();
            setGameState(data);
            const chess = new Chess(data.fen);
            setGame(chess);
            setLoading(false);

            if (data.visitorName && !nameSubmitted) {
                setVisitorName(data.visitorName);
                setNameSubmitted(true);
            }

            if (data.status === 'black_to_move') {
                setMoveMessage('Your turn — make a move as Black.');
            } else if (data.status === 'waiting_for_hugo') {
                setMoveMessage('Move sent! Hugo has been notified. Waiting for his response...');
                startPolling();
            }
        } catch (err) {
            const initialFen = 'r1b2r1k/ppppqppp/2n2n2/4N3/2B1P3/2N5/PPPP1PPP/R1BQK2R b KQ - 0 1';
            setGame(new Chess(initialFen));
            setGameState({ fen: initialFen, status: 'black_to_move', moveHistory: [] });
            setMoveMessage('Preview mode — no backend connected.');
            setLoading(false);
        }
    }, []);

    const startPolling = useCallback(() => {
        if (pollRef.current) return;
        pollRef.current = setInterval(async () => {
            try {
                const res = await fetch(`${API_URL}/game`);
                const data = await res.json();
                if (data.status === 'black_to_move') {
                    setGameState(data);
                    setGame(new Chess(data.fen));
                    setMoveMessage(`Hugo played ${data.lastMove?.san || '???'}. Your turn!`);
                    clearInterval(pollRef.current);
                    pollRef.current = null;
                }
            } catch (_) {}
        }, 5000);
    }, []);

    useEffect(() => {
        fetchState();
        return () => {
            if (pollRef.current) clearInterval(pollRef.current);
        };
    }, [fetchState]);

    const onDrop = async (sourceSquare, targetSquare, piece) => {
        if (!game || !gameState) return false;
        if (gameState.status !== 'black_to_move') return false;
        if (!nameSubmitted) return false;
        if (piece[0] === 'w') return false;

        const move = game.move({
            from: sourceSquare,
            to: targetSquare,
            promotion: 'q',
        });

        if (!move) return false;

        setGame(new Chess(game.fen()));
        setMoveMessage('Sending your move...');

        try {
            const res = await fetch(`${API_URL}/move`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    from: sourceSquare,
                    to: targetSquare,
                    fen: game.fen(),
                    san: move.san,
                    visitorName,
                    visitorEmail: visitorEmail || undefined,
                }),
            });

            if (res.ok) {
                setGameState(prev => ({ ...prev, status: 'waiting_for_hugo' }));
                setMoveMessage('Move sent! Hugo has been notified. Waiting for his response...');
                startPolling();
            } else {
                const err = await res.json();
                setMoveMessage(err.error || 'Something went wrong.');
                game.undo();
                setGame(new Chess(game.fen()));
            }
        } catch {
            setMoveMessage('Network error. Please try again.');
            game.undo();
            setGame(new Chess(game.fen()));
        }

        return true;
    };

    const handleReady = () => {
        if (visitorName.trim()) setNameSubmitted(true);
    };

    const handleReset = async () => {
        if (!adminToken.trim()) return;
        setResetStatus('Resetting...');

        try {
            const res = await fetch(`${API_URL}/admin/reset`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ token: adminToken }),
            });

            const data = await res.json();

            if (res.ok) {
                setResetStatus('Game reset!');
                setNameSubmitted(false);
                setVisitorName('');
                setVisitorEmail('');
                setAdminToken('');
                if (pollRef.current) {
                    clearInterval(pollRef.current);
                    pollRef.current = null;
                }
                await fetchState();
                setTimeout(() => setResetStatus(''), 3000);
            } else {
                setResetStatus(data.error || 'Reset failed');
            }
        } catch {
            setResetStatus('Network error');
        }
    };

    const isLocked = gameState?.status !== 'black_to_move' || !nameSubmitted;
    const isWaiting = gameState?.status === 'waiting_for_hugo';

    if (loading) {
        return (
            <div className="loader-screen">
                <div className="loader-piece">♞</div>
                <p>Setting up the board...</p>
            </div>
        );
    }

    if (error) {
        return (
            <div className="loader-screen">
                <p className="error-text">{error}</p>
            </div>
        );
    }

    return (
        <div className="app">
            <div className="grain-overlay" />

            <header className="header">
                <div className="header-accent" />
                <h1>Søknad Fonn Group</h1>
                <p className="subtitle">A game of chess — your move, delivered by email</p>
            </header>

            <main className="main">
                <div className="board-section">
                    <div className="player-label top">
                        <span className="piece-icon">♔</span>
                        <span>Hugo <span className="tag white-tag">White</span></span>
                    </div>

                    <div className={`board-wrapper ${isWaiting ? 'waiting' : ''}`}>
                        {isWaiting && (
                            <div className="waiting-overlay">
                                <div className="pulse-ring" />
                                <span>Waiting for Hugo...</span>
                            </div>
                        )}
                        <Chessboard
                            position={game?.fen()}
                            onPieceDrop={onDrop}
                            boardOrientation="black"
                            arePiecesDraggable={!isLocked}
                            boardWidth={440}
                            customBoardStyle={{
                                borderRadius: '4px',
                                boxShadow: '0 8px 40px rgba(0,0,0,0.4)',
                            }}
                            customDarkSquareStyle={{ backgroundColor: '#779952' }}
                            customLightSquareStyle={{ backgroundColor: '#edeed1' }}
                        />
                    </div>

                    <div className="player-label bottom">
                        <span className="piece-icon">♚</span>
                        <span>{nameSubmitted ? visitorName : 'You'} <span className="tag black-tag">Black</span></span>
                    </div>
                </div>

                <div className="side-panel">
                    {!nameSubmitted ? (
                        <div className="name-prompt">
                            <h2>Before you play</h2>
                            <p>Write a name so i know who moved. If you write your mail for move notifications, you need to accept the AWS mail subcription (applies only to mails from this app).</p>
                            <div className="name-fields">
                                <input
                                    type="text"
                                    placeholder="Your name"
                                    value={visitorName}
                                    onChange={e => setVisitorName(e.target.value)}
                                    onKeyDown={e => {
                                        if (e.key === 'Enter' && visitorName.trim()) handleReady();
                                    }}
                                    maxLength={30}
                                    autoFocus
                                />
                                <input
                                    type="email"
                                    placeholder="Your email (optional)"
                                    value={visitorEmail}
                                    onChange={e => setVisitorEmail(e.target.value)}
                                    onKeyDown={e => {
                                        if (e.key === 'Enter' && visitorName.trim()) handleReady();
                                    }}
                                    maxLength={100}
                                />
                                <button
                                    onClick={handleReady}
                                    disabled={!visitorName.trim()}
                                >
                                    Ready
                                </button>
                            </div>
                            {visitorEmail && (
                                <p className="email-note">You'll receive a confirmation email from AWS to verify your address.</p>
                            )}
                        </div>
                    ) : (
                        <div className="game-info">
                            <h2>How it works</h2>
                            <ol>
                                <li>You make <strong>one move</strong> as Black</li>
                                <li>Hugo gets an <strong>email notification</strong></li>
                                <li>He replies with his move</li>
                                <li>You get notified — your turn again</li>
                            </ol>

                            <div className={`status-card ${isWaiting ? 'status-waiting' : 'status-active'}`}>
                                <div className="status-dot" />
                                <p>{moveMessage}</p>
                            </div>

                            {gameState?.moveHistory?.length > 0 && (
                                <div className="move-log">
                                    <h3>Moves</h3>
                                    <div className="moves-list">
                                        {gameState.moveHistory.map((m, i) => (
                                            <div key={i} className={`move-entry ${m.by === 'visitor' ? 'move-black' : 'move-white'}`}>
                                                <span className="move-num">{i + 1}.</span>
                                                <span className="move-san">{m.san}</span>
                                                <span className="move-by">{m.by === 'visitor' ? visitorName : 'Hugo'}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    <div className="about-card">
                        <p>
                            Built with React, AWS Lambda, DynamoDB &amp; SNS.
                            <br />
                            <a href="https://github.com/hugoolov" target="_blank" rel="noopener noreferrer">
                                github.com/hugoolov
                            </a>
                        </p>
                    </div>

                    <div className="admin-panel">
                        <details>
                            <summary>Admin</summary>
                            <div className="admin-content">
                                <input
                                    type="password"
                                    placeholder="Admin token"
                                    value={adminToken}
                                    onChange={e => setAdminToken(e.target.value)}
                                    onKeyDown={e => {
                                        if (e.key === 'Enter') handleReset();
                                    }}
                                />
                                <button onClick={handleReset} disabled={!adminToken.trim()}>
                                    Reset Game
                                </button>
                                {resetStatus && <p className="reset-status">{resetStatus}</p>}
                            </div>
                        </details>
                    </div>
                </div>
            </main>
        </div>
    );
}