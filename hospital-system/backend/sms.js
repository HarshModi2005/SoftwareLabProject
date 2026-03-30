require('dotenv').config();

// Twilio integration for SMS notifications
const accountSid = process.env.TWILIO_ACCOUNT_SID;
const authToken = process.env.TWILIO_AUTH_TOKEN;
const fromNumber = process.env.TWILIO_PHONE_NUMBER;

let twilioClient = null;

const initTwilio = () => {
    if (accountSid && authToken && accountSid !== 'mock_account_sid') {
        try {
            twilioClient = require('twilio')(accountSid, authToken);
            console.log('[SMS] Twilio client initialized');
            return true;
        } catch (error) {
            console.log('[SMS] Twilio initialization failed, using mock mode:', error.message);
            return false;
        }
    }
    console.log('[SMS] Running in mock mode (no real Twilio credentials)');
    return false;
};

const sendSMS = async (to, message) => {
    // Validate phone number format
    const phoneRegex = /^\+?[1-9]\d{1,14}$/;
    if (!phoneRegex.test(to)) {
        console.log(`[SMS] Invalid phone number format: ${to}`);
        return { success: false, error: 'Invalid phone number format' };
    }

    if (twilioClient && fromNumber && fromNumber !== '+15555555555') {
        try {
            const result = await twilioClient.messages.create({
                body: message,
                from: fromNumber,
                to: to
            });
            console.log(`[SMS] Message sent successfully. SID: ${result.sid}`);
            return { success: true, sid: result.sid };
        } catch (error) {
            console.log(`[SMS] Failed to send message: ${error.message}`);
            return { success: false, error: error.message };
        }
    }

    // Mock mode - log the message
    console.log(`[SMS MOCK] To: ${to}`);
    console.log(`[SMS MOCK] Message: ${message}`);
    return { success: true, mock: true, message: 'SMS logged (mock mode)' };
};

const sendUrgentShiftAlert = async (phoneNumbers, shiftDetails) => {
    const { dept, shiftId, date, time } = shiftDetails;
    const message = `URGENT: Coverage needed for ${dept} shift on ${date} (${time}). Shift ID: ${shiftId}. Please contact your manager immediately. - Hospital Management System`;
    
    const results = [];
    for (const phone of phoneNumbers) {
        const result = await sendSMS(phone, message);
        results.push({ phone, ...result });
    }
    return results;
};

const sendOTP = async (phone, otp) => {
    const message = `Your Hospital System verification code is: ${otp}. Valid for ${process.env.OTP_EXPIRY_MINUTES || 5} minutes. Do not share this code.`;
    return sendSMS(phone, message);
};

const sendLeaveStatusNotification = async (phone, status, dates) => {
    const message = `Your leave request for ${dates} has been ${status}. - Hospital Management System`;
    return sendSMS(phone, message);
};

const sendSwapStatusNotification = async (phone, status, shiftId) => {
    const message = `Your shift swap request for Shift #${shiftId} has been ${status}. - Hospital Management System`;
    return sendSMS(phone, message);
};

module.exports = {
    initTwilio,
    sendSMS,
    sendUrgentShiftAlert,
    sendOTP,
    sendLeaveStatusNotification,
    sendSwapStatusNotification
};
