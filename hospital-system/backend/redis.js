const redis = require('redis');
require('dotenv').config();

let redisClient = null;
let isConnected = false;

// Fallback in-memory cache for when Redis is unavailable
const memoryCache = new Map();
const cacheExpiry = new Map();

const getMemoryCache = (key) => {
    if (cacheExpiry.has(key) && Date.now() > cacheExpiry.get(key)) {
        memoryCache.delete(key);
        cacheExpiry.delete(key);
        return null;
    }
    return memoryCache.get(key) || null;
};

const setMemoryCache = (key, value, ttlSeconds = 300) => {
    memoryCache.set(key, value);
    cacheExpiry.set(key, Date.now() + (ttlSeconds * 1000));
};

const connectRedis = async () => {
    if (redisClient) return redisClient;
    
    try {
        redisClient = redis.createClient({
            socket: {
                host: process.env.REDIS_HOST || 'localhost',
                port: parseInt(process.env.REDIS_PORT) || 6379,
                reconnectStrategy: (retries) => {
                    if (retries > 10) {
                        console.log('[Redis] Max retries reached, falling back to memory cache');
                        return new Error('Max retries reached');
                    }
                    return Math.min(retries * 100, 3000);
                }
            },
            password: process.env.REDIS_PASSWORD || undefined
        });

        redisClient.on('connect', () => {
            console.log('[Redis] Connected successfully');
            isConnected = true;
        });

        redisClient.on('error', (err) => {
            console.log('[Redis] Connection error, using memory cache fallback:', err.message);
            isConnected = false;
        });

        redisClient.on('end', () => {
            console.log('[Redis] Connection ended');
            isConnected = false;
        });

        await redisClient.connect();
        return redisClient;
    } catch (error) {
        console.log('[Redis] Failed to connect, using memory cache fallback:', error.message);
        isConnected = false;
        return null;
    }
};

const getCache = async (key) => {
    if (isConnected && redisClient) {
        try {
            const data = await redisClient.get(key);
            return data ? JSON.parse(data) : null;
        } catch (error) {
            console.log('[Redis] Get error, falling back to memory:', error.message);
            return getMemoryCache(key);
        }
    }
    return getMemoryCache(key);
};

const setCache = async (key, value, ttlSeconds = 300) => {
    if (isConnected && redisClient) {
        try {
            await redisClient.setEx(key, ttlSeconds, JSON.stringify(value));
            return true;
        } catch (error) {
            console.log('[Redis] Set error, falling back to memory:', error.message);
            setMemoryCache(key, value, ttlSeconds);
            return false;
        }
    }
    setMemoryCache(key, value, ttlSeconds);
    return false;
};

const deleteCache = async (key) => {
    if (isConnected && redisClient) {
        try {
            await redisClient.del(key);
        } catch (error) {
            console.log('[Redis] Delete error:', error.message);
        }
    }
    memoryCache.delete(key);
    cacheExpiry.delete(key);
};

const clearCache = async (pattern = '*') => {
    if (isConnected && redisClient) {
        try {
            if (pattern === '*') {
                await redisClient.flushDb();
            } else {
                const keys = await redisClient.keys(pattern);
                if (keys.length > 0) {
                    await redisClient.del(keys);
                }
            }
        } catch (error) {
            console.log('[Redis] Clear error:', error.message);
        }
    }
    memoryCache.clear();
    cacheExpiry.clear();
};

const disconnectRedis = async () => {
    if (redisClient) {
        await redisClient.quit();
        redisClient = null;
        isConnected = false;
    }
};

/** 2FA OTP: Redis when connected, else in-process Map (single-instance only) */
const OTP_KEY = 'hospital:otp:';
const otpMemory = new Map();

const setOtp = async (empId, otp, ttlSeconds = 300) => {
    const expires = Date.now() + ttlSeconds * 1000;
    const payload = JSON.stringify({ otp, expires });
    if (isConnected && redisClient) {
        try {
            await redisClient.setEx(`${OTP_KEY}${empId}`, ttlSeconds, payload);
            return;
        } catch (error) {
            console.log('[Redis] OTP set error, using memory:', error.message);
        }
    }
    otpMemory.set(empId, { otp, expires });
};

const getOtp = async (empId) => {
    if (isConnected && redisClient) {
        try {
            const raw = await redisClient.get(`${OTP_KEY}${empId}`);
            if (!raw) return null;
            return JSON.parse(raw);
        } catch (error) {
            console.log('[Redis] OTP get error, checking memory:', error.message);
        }
    }
    const local = otpMemory.get(empId);
    return local || null;
};

const deleteOtp = async (empId) => {
    if (isConnected && redisClient) {
        try {
            await redisClient.del(`${OTP_KEY}${empId}`);
        } catch (error) {
            console.log('[Redis] OTP delete error:', error.message);
        }
    }
    otpMemory.delete(empId);
};

module.exports = {
    connectRedis,
    getCache,
    setCache,
    deleteCache,
    clearCache,
    disconnectRedis,
    isConnected: () => isConnected,
    setOtp,
    getOtp,
    deleteOtp
};
