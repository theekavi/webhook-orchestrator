import { readFileSync } from 'fs';
import { join } from 'path';
import { pool, closePool } from './pool';
import { logger } from '../utils/logger';

async function migrate(): Promise<void> {
  const schemaPath = join(__dirname, 'schema.sql');
  const sql = readFileSync(schemaPath, 'utf-8');

  logger.info('running migrations...');
  await pool.query(sql);
  logger.info('migrations complete');
}

migrate()
  .then(() => closePool())
  .then(() => process.exit(0))
  .catch((err) => {
    logger.error({ err }, 'migration failed');
    closePool().finally(() => process.exit(1));
  });
