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
  fen: '3qr2k/1p3rbp/2p3p1/p7/P2pBNn1/1P3n2/6P1/B1Q1RR1K b - - 1 30',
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