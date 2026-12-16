import { CreateBucketCommand, HeadBucketCommand, S3Client } from '@aws-sdk/client-s3';
import { Redis } from 'ioredis';
import postgres from 'postgres';
import { config } from './config.ts';

/** Long-lived clients shared by the whole service. */
export interface Deps {
  sql: postgres.Sql;
  redis: Redis;
  s3: S3Client;
  /** Creates the media bucket if missing; resolves once it exists. */
  ensureBucket: () => Promise<void>;
  close: () => Promise<void>;
}

export function createDeps(): Deps {
  const sql = postgres(config.databaseUrl, { max: 10, onnotice: () => {} });
  const redis = new Redis(config.redisUrl, { maxRetriesPerRequest: 2 });
  const s3 = new S3Client({
    endpoint: config.s3.endpoint,
    region: config.s3.region,
    forcePathStyle: true,
    credentials: {
      accessKeyId: config.s3.accessKeyId,
      secretAccessKey: config.s3.secretAccessKey,
    },
  });

  let bucketReady = false;
  const ensureBucket = async () => {
    if (bucketReady) return;
    try {
      await s3.send(new HeadBucketCommand({ Bucket: config.s3.bucket }));
    } catch (error) {
      const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata
        ?.httpStatusCode;
      if (status !== 404) throw error;
      await s3.send(new CreateBucketCommand({ Bucket: config.s3.bucket }));
    }
    bucketReady = true;
  };

  const close = async () => {
    await Promise.allSettled([sql.end({ timeout: 5 }), redis.quit()]);
    s3.destroy();
  };

  return { sql, redis, s3, ensureBucket, close };
}
