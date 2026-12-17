import mongoose from 'mongoose';
import { readFileSync } from 'fs';
import { join } from 'path';

const URI_FILE = join(__dirname, '../.db-uri');

export async function connectTestDB(): Promise<void> {
    if (mongoose.connection.readyState !== 0) return;
    const baseUri = readFileSync(URI_FILE, 'utf-8');
    const withSlash = baseUri.endsWith('/') ? baseUri : `${baseUri}/`;
    const uri = `${withSlash}recetar_test`;
    process.env.MONGODB_URI = uri;
    await mongoose.connect(uri);
}

export async function disconnectTestDB(): Promise<void> {
    await mongoose.disconnect();
}

export async function clearCollections(): Promise<void> {
    const db = mongoose.connection.db;
    if (!db) return;
    const collections = await db.listCollections().toArray();
    const userCollections = collections.filter(collection =>
        !collection.name.startsWith('system.') && collection.name !== 'FeatureCompatibilityVersion',
    );
    await Promise.all(userCollections.map(collection => db.collection(collection.name).deleteMany({})));
}
