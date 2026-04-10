const { DynamoDBClient, GetItemCommand, PutItemCommand } = require('@aws-sdk/client-dynamodb');
const { marshall, unmarshall } = require('@aws-sdk/util-dynamodb');
const { SNSClient, PublishCommand } = require('@aws-sdk/client-sns');
const { timingSafeEqual } = require('crypto');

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

        const updatedGame = {
            ...game,
            status: 'black_to_move',
            lastMove: { san: move.trim(), by: PLAYER },
            moveHistory: [
                ...(game.moveHistory || []),
                { san: move.trim(), by: PLAYER, at: new Date().toISOString() },
            ],
            updatedAt: new Date().toISOString(),
        };

        await db.send(new PutItemCommand({
            TableName: TABLE,
            Item: marshall(updatedGame),
        }));

        // Notify the visitor that Hugo has moved
        if (game.visitorEmail) {
            const visitorName = game.visitorName || 'Challenger';
            await sns.send(new PublishCommand({
                TopicArn: VISITOR_TOPIC_ARN,
                Subject: `${PLAYER} played ${move.trim()} — your turn!`,
                Message: `Hey ${visitorName}!\n\n${PLAYER} just played ${move.trim()} on the chess challenge.\n\nIt's your turn now — head back to the board and make your move!`,
            }));
        }

        return respond(200, { success: true, move: move.trim(), status: 'black_to_move' });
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