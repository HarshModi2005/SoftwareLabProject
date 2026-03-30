const crypto = require('crypto');
require('dotenv').config();

const ENCRYPTION_KEY = process.env.DB_ENCRYPTION_KEY || 'hospital-encryption-key-32b!';
const ALGORITHM = 'aes-256-cbc';

// Derive a 32-byte key from the provided key
const getKey = () => {
    return crypto.createHash('sha256').update(ENCRYPTION_KEY).digest();
};

const encrypt = (text) => {
    try {
        const key = getKey();
        const iv = crypto.randomBytes(16);
        const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
        let encrypted = cipher.update(text, 'utf8', 'hex');
        encrypted += cipher.final('hex');
        // Per-operation IV prepended for decryption (never reuse IVs with the same key)
        return iv.toString('hex') + ':' + encrypted;
    } catch (error) {
        console.error('[Encryption] Error:', error.message);
        return text; // Return original if encryption fails
    }
};

const decrypt = (encryptedText) => {
    try {
        const key = getKey();
        const parts = encryptedText.split(':');
        if (parts.length !== 2) {
            // Not encrypted, return as-is
            return encryptedText;
        }
        const ivFromText = Buffer.from(parts[0], 'hex');
        const encrypted = parts[1];
        const decipher = crypto.createDecipheriv(ALGORITHM, key, ivFromText);
        let decrypted = decipher.update(encrypted, 'hex', 'utf8');
        decrypted += decipher.final('utf8');
        return decrypted;
    } catch (error) {
        // If decryption fails, assume it wasn't encrypted
        return encryptedText;
    }
};

const encryptObject = (obj, fields = []) => {
    if (!obj || typeof obj !== 'object') return obj;
    
    const encrypted = { ...obj };
    fields.forEach(field => {
        if (encrypted[field]) {
            encrypted[field] = encrypt(encrypted[field]);
        }
    });
    return encrypted;
};

const decryptObject = (obj, fields = []) => {
    if (!obj || typeof obj !== 'object') return obj;
    
    const decrypted = { ...obj };
    fields.forEach(field => {
        if (decrypted[field]) {
            decrypted[field] = decrypt(decrypted[field]);
        }
    });
    return decrypted;
};

const hashPassword = (password) => {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
    return `${salt}:${hash}`;
};

const verifyPassword = (password, storedHash) => {
    const [salt, hash] = storedHash.split(':');
    const verifyHash = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
    return hash === verifyHash;
};

const generateSecureToken = (length = 32) => {
    return crypto.randomBytes(length).toString('hex');
};

const generateOTP = (length = 6) => {
    const digits = '0123456789';
    let otp = '';
    for (let i = 0; i < length; i++) {
        otp += digits[crypto.randomInt(0, digits.length)];
    }
    return otp;
};

module.exports = {
    encrypt,
    decrypt,
    encryptObject,
    decryptObject,
    hashPassword,
    verifyPassword,
    generateSecureToken,
    generateOTP
};
