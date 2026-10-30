import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import mysql from 'mysql2/promise';

const TEST_DB = 'web_chat_test';

// Runs once before all test files: create the test database from schema.sql
export default async function setup() {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    multipleStatements: true,
  });

  try {
    await connection.query(`CREATE DATABASE IF NOT EXISTS \`${TEST_DB}\``);
    await connection.query(`USE \`${TEST_DB}\``);
    // Tests run from the server folder (npm test)
    await connection.query(fs.readFileSync(path.resolve('schema.sql'), 'utf8'));
  } finally {
    await connection.end();
  }
}
