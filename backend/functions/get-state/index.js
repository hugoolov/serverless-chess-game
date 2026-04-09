const { DynamoDBClient, GetItemCommand, PutItemCommand } = require('@aws-sdk/client-dynamodb');
const { marshall, unmarshall } = require('@aws-sdk/util-dynamodb');

const db = new DynamoDBClient({});
const TABLE = process.env.TABLE_NAME;
const GAME_ID = 'current';

// A near-finished game: White (Hugo) is about to win.
// Black (the visitor) has one meaningful move to make.
// Position: White has a strong attack, black can try to defend.
const INITIAL_STATE = {
  gameId: GAME_ID,
  // FEN: a position where white is clearly winning but black gets one move
  fen: 'r1b2r1k/ppppqppp/2n2n2/4N3/2B1P3/2N5/PPPP1PPP/R1BQK2R b KQ - 0 1',
  status: 'black_to_move',    // black_to_move | waiting_for_hugo | hugo_to_move | game_over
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

    // No game yet — seed the initial position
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
