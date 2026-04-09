const { DynamoDBClient, GetItemCommand, PutItemCommand } = require('@aws-sdk/client-dynamodb');
const { marshall, unmarshall } = require('@aws-sdk/util-dynamodb');
const { timingSafeEqual } = require('crypto');
const { Chess } = require('chess.js');

const db = new DynamoDBClient({});
const TABLE = process.env.TABLE_NAME;
const ADMIN_TOKEN = process.env.ADMIN_TOKEN;
const PLAYER = process.env.PLAYER_NAME || 'Hugo';
const GAME_ID = 'current';

function safeCompare(a, b) {
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length !== bufB.length) return false;
    return timingSafeEqual(bufA, bufB);
}

exports.handler = async (event) => {
    try {
        const body = JSON.parse(event.body || '{}');
        const { token, move } = body;

        if (!token || !safeCompare(token, ADMIN_TOKEN)) {
            return respond(401, { error: 'Invalid token' });
        }

        if (!move || !move.trim()) {
            return respond(400, { error: 'No move provided' });
        }

        const result = await db.send(new GetItemCommand({
            TableName: TABLE,
            Key: marshall({ gameId: GAME_ID }),
        }));

        if (!result.Item) {
            return respond(404, { error: 'No game found' });
        }

        const game = unmarshall(result.Item);

        if (game.status !== 'waiting_for_hugo') {
            return respond(409, { error: 'Not waiting for your move right now' });
        }

        const chess = new Chess(game.fen);

        let result_move;
        try {
            result_move = chess.move(move.trim());
        } catch {
            return respond(400, {
                error: `Illegal move: ${move.trim()}`,
                fen: game.fen,
                turn: chess.turn(),
            });
        }

        const updatedGame = {
            ...game,
            fen: chess.fen(),
            status: chess.isGameOver() ? 'game_over' : 'black_to_move',
            lastMove: { san: result_move.san, from: result_move.from, to: result_move.to, by: PLAYER },
            moveHistory: [
                ...(game.moveHistory || []),
                { san: result_move.san, from: result_move.from, to: result_move.to, by: PLAYER, at: new Date().toISOString() },
            ],
            updatedAt: new Date().toISOString(),
        };

        await db.send(new PutItemCommand({
            TableName: TABLE,
            Item: marshall(updatedGame),
        }));

        return respond(200, {
            success: true,
            move: result_move.san,
            fen: chess.fen(),
            status: updatedGame.status,
            gameOver: chess.isGameOver(),
        });
    } catch (err) {
        console.error('AdminMove error:', err);
        return respond(500, { error: 'Failed to process move' });
    }
};

function respond(statusCode, body) {
    return {
        statusCode,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    };
}