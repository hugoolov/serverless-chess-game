const { DynamoDBClient, GetItemCommand, PutItemCommand } = require('@aws-sdk/client-dynamodb');
const { marshall, unmarshall } = require('@aws-sdk/util-dynamodb');
const { SNSClient, PublishCommand } = require('@aws-sdk/client-sns');
const { timingSafeEqual } = require('crypto');
const { Chess } = require('chess.js');

const db = new DynamoDBClient({});
const sns = new SNSClient({});
const TABLE = process.env.TABLE_NAME;
const ADMIN_TOKEN = process.env.ADMIN_TOKEN;
const PLAYER = process.env.PLAYER_NAME || 'Hugo';
const VISITOR_TOPIC_ARN = process.env.VISITOR_SNS_TOPIC_ARN;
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

        // Apply the move to the current board position
        const chess = new Chess(game.fen);
        const applied = chess.move(move.trim());

        if (!applied) {
            return respond(400, { error: `Invalid move: "${move.trim()}" is not legal in the current position` });
        }

        const updatedGame = {
            ...game,
            fen: chess.fen(),
            status: 'black_to_move',
            lastMove: { san: applied.san, by: PLAYER },
            moveHistory: [
                ...(game.moveHistory || []),
                { san: applied.san, by: PLAYER, at: new Date().toISOString() },
            ],
            updatedAt: new Date().toISOString(),
        };

        await db.send(new PutItemCommand({
            TableName: TABLE,
            Item: marshall(updatedGame),
        }));

        if (game.visitorEmail) {
            const visitorName = game.visitorName || 'Challenger';
            await sns.send(new PublishCommand({
                TopicArn: VISITOR_TOPIC_ARN,
                Subject: `${PLAYER} played ${applied.san} — your turn!`,
                Message: `Hey ${visitorName}!\n\n${PLAYER} just played ${applied.san} on the chess challenge.\n\nIt's your turn now — head back to the board and make your move!`,
            }));
        }

        return respond(200, { success: true, move: applied.san, fen: chess.fen(), status: 'black_to_move' });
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