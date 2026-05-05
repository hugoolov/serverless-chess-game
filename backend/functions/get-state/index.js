const { DynamoDBClient, GetItemCommand, PutItemCommand } = require('@aws-sdk/client-dynamodb');
const { marshall, unmarshall } = require('@aws-sdk/util-dynamodb');

const db = new DynamoDBClient({});
const TABLE = process.env.TABLE_NAME;
const GAME_ID = 'current';

const INITIAL_STATE = {
  gameId: GAME_ID,
  fen: '3qr2k/1p3rbp/2p3p1/p7/P2pBNn1/1P3n2/6P1/B1Q1RR1K b - - 1 30',
  status: 'black_to_move',
  moveHistory: [],
  lastMove: null,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

exports.handler = async () => {
  try {
    const result = await db.send(new GetItemCommand({
      TableName: TABLE,
      Key: marshall({ gameId: GAME_ID }),
    }));

    if (result.Item) {
      const game = unmarshall(result.Item);
      return respond(200, game);
    }

    await db.send(new PutItemCommand({
      TableName: TABLE,
      Item: marshall(INITIAL_STATE),
    }));

    return respond(200, INITIAL_STATE);
  } catch (err) {
    console.error('GetState error:', err);
    return respond(500, { error: 'Failed to fetch game state' });
  }
};

function respond(statusCode, body) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}
