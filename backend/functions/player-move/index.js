const { DynamoDBClient, GetItemCommand, PutItemCommand } = require('@aws-sdk/client-dynamodb');
const { marshall, unmarshall } = require('@aws-sdk/util-dynamodb');
const { SNSClient, PublishCommand, SubscribeCommand } = require('@aws-sdk/client-sns');

const db = new DynamoDBClient({});
const sns = new SNSClient({});
const TABLE = process.env.TABLE_NAME;
const TOPIC_ARN = process.env.SNS_TOPIC_ARN;
const VISITOR_TOPIC_ARN = process.env.VISITOR_SNS_TOPIC_ARN;
const PLAYER = process.env.PLAYER_NAME || 'Hugo';
const GAME_ID = 'current';

exports.handler = async (event) => {
    try {
        const body = JSON.parse(event.body || '{}');
        const { from, to, fen, san, visitorName, visitorEmail } = body;

        if (!from || !to || !fen) {
            return respond(400, { error: 'Missing required fields: from, to, fen' });
        }

        const result = await db.send(new GetItemCommand({
            TableName: TABLE,
            Key: marshall({ gameId: GAME_ID }),
        }));

        if (!result.Item) {
            return respond(404, { error: 'No active game found' });
        }

        const game = unmarshall(result.Item);

        if (game.status !== 'black_to_move') {
            return respond(409, { error: 'It is not your turn. Waiting for ' + PLAYER + ' to move.' });
        }

        // Subscribe visitor email on their first move
        if (visitorEmail && !game.visitorEmail) {
            await sns.send(new SubscribeCommand({
                TopicArn: VISITOR_TOPIC_ARN,
                Protocol: 'email',
                Endpoint: visitorEmail,
            }));
        }

        const updatedGame = {
            ...game,
            fen,
            status: 'waiting_for_hugo',
            visitorName: visitorName || game.visitorName || 'Anonymous',
            visitorEmail: visitorEmail || game.visitorEmail || null,
            lastMove: { from, to, san, by: 'visitor', visitorName: visitorName || 'Anonymous' },
            moveHistory: [...(game.moveHistory || []), { from, to, san, by: 'visitor', at: new Date().toISOString() }],
            updatedAt: new Date().toISOString(),
        };

        await db.send(new PutItemCommand({
            TableName: TABLE,
            Item: marshall(updatedGame),
        }));

        const name = visitorName || 'Someone';
        const moveDesc = san || `${from}-${to}`;
        await sns.send(new PublishCommand({
            TopicArn: TOPIC_ARN,
            Subject: `Chess Challenge: ${name} played ${moveDesc}`,
            Message: `${name} played ${moveDesc} on your chess challenge!\n\nMake your move via the admin API.`,
        }));

        return respond(200, { success: true, status: 'waiting_for_hugo' });
    } catch (err) {
        console.error('MakeMove error:', err);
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