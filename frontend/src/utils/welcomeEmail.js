import api from '../services/api';

/** Emails a student their login. Resolves to 'sent' or the reason it was not. */
export const sendWelcomeEmail = async (studentId, password) => {
  try {
    const { data } = await api.post(`/accounts/students/${studentId}/send_welcome_email/`, { password });
    return data.welcome_email;
  } catch (error) {
    console.error('Error sending welcome email:', error);
    return 'failed';
  }
};
