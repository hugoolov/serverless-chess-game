const { DynamoDBClient, PutItemCommand } = require('@aws-sdk/client-dynamodb');
const { marshall } = require('@aws-sdk/util-dynamodb');
const { timingSafeEqual } = require('crypto');

const db = new DynamoDBClient({});
const TABLE = process.env.TABLE_NAME;
const ADMIN_TOKEN = process.env.ADMIN_TOKEN;
const GAME_ID = 'current';

// Initial game state - same as in get-state function
const INITIAL_STATE = {
  gameId: GAME_ID,
  fen: 'r1b2r1k/ppppqppp/2n2n2/4N3/2B1P3/2N5/PPPP1PPP/R1BQK2R b KQ - 0 1',
  status: 'black_to_move',
  moveHistory: [],
  lastMove: null,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

function safeCompare(a, b) {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

exports.handler = async (event) => {
  try {
    const body = JSON.parse(event.body || '{}');
    const { token } = body;

    if (!token || !safeCompare(token, ADMIN_TOKEN)) {
      return respond(401, { error: 'Invalid token' });
    }

    // Reset the game to initial state
    await db.send(new PutItemCommand({
      TableName: TABLE,
      Item: marshall(INITIAL_STATE),
    }));

    return respond(200, {
      success: true,
      message: 'Game has been reset to initial state',
      gameState: INITIAL_STATE,
    });
  } catch (err) {
    console.error('ResetGame error:', err);
    return respond(500, { error: 'Failed to reset game' });
  }
};

function respond(statusCode, body) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}