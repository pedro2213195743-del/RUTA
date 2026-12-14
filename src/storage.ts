import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "./config.js";

const hasCustomEndpoint = Boolean(env.S3_ENDPOINT && env.S3_ENDPOINT.trim().length > 0);
const useSseAes256 =
  env.S3_SSE_AES256 === "true" || (env.S3_SSE_AES256 === undefined && !hasCustomEndpoint);

const s3 = new S3Client({
  region: env.S3_REGION,
  ...(hasCustomEndpoint ? { endpoint: env.S3_ENDPOINT!.trim(), forcePathStyle: true } : {}),
  credentials:
    env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY
      ? { accessKeyId: env.AWS_ACCESS_KEY_ID, secretAccessKey: env.AWS_SECRET_ACCESS_KEY }
      : undefined
});

export async function putPrivateObject(key: string, body: Buffer, contentType: string) {
  await s3.send(
    new PutObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: key,
      Body: body,
      ContentType: contentType,
      CacheControl: "private, no-store, max-age=0",
      ContentDisposition: "inline",
      ...(useSseAes256 ? { ServerSideEncryption: "AES256" } : {})
      // Jamás usar ACL=public-read. El bucket se mantiene privado y solo se accede por URLs firmadas de 60s.
    })
  );
}

export async function signedDocumentUrl(key: string) {
  return getSignedUrl(
    s3,
    new GetObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: key,
      ResponseCacheControl: "private, no-store, max-age=0"
    }),
    { expiresIn: 60 }
  );
}

export async function deletePrivateObject(key: string) {
  await s3.send(new DeleteObjectCommand({ Bucket: env.S3_BUCKET, Key: key }));
}

export function getStorageDiagnostics() {
  return {
    bucket: env.S3_BUCKET,
    region: env.S3_REGION,
    customEndpoint: hasCustomEndpoint,
    sseAes256: useSseAes256,
    signedUrlTtlSeconds: 60
  };
}
