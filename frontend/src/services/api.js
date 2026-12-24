import axios from 'axios';

// Live builds call the API through this site's own address (see the /api rewrite
// in vercel.json). Calling the backend's address directly fails on networks that
// cannot reach the IP addresses it resolves to, even when this site loads.
const API_BASE = import.meta.env.PROD
  ? '/api'
  : import.meta.env.VITE_API_URL || 'http://localhost:8000/api';

// Create axios instance with base configuration
const api = axios.create({
  baseURL: API_BASE,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor to add auth token
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('access_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

const clearSession = () => {
  localStorage.removeItem('access_token');
  localStorage.removeItem('refresh_token');
  localStorage.removeItem('user');
};

// The backend rotates refresh tokens: each refresh returns a new one and
// blacklists the old one. The new token must be stored, and parallel 401s must
// share one refresh call, otherwise the next refresh logs the user out.
let refreshInFlight = null;

const requestNewAccessToken = async () => {
  const refresh = localStorage.getItem('refresh_token');
  if (!refresh) throw new Error('No refresh token');

  try {
    const { data } = await axios.post(
      `${API_BASE}/token/refresh/`,
      { refresh }
    );
    localStorage.setItem('access_token', data.access);
    if (data.refresh) localStorage.setItem('refresh_token', data.refresh);
    return data.access;
  } catch (error) {
    // Another browser tab may have used this refresh token first.
    const latest = localStorage.getItem('refresh_token');
    if (latest && latest !== refresh) return localStorage.getItem('access_token');
    throw error;
  }
};

export const refreshToken = () => {
  refreshInFlight ??= requestNewAccessToken().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
};

// Response interceptor to handle errors
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    // Refused even with a fresh token: the account was deactivated or its
    // password was changed.
    if (error.response?.status === 401 && originalRequest._retry) {
      clearSession();
      window.location.href = '/login';
      return Promise.reject(error);
    }

    // If 401 error and not already retried
    if (
      error.response?.status === 401 &&
      !originalRequest._retry &&
      localStorage.getItem('refresh_token')
    ) {
      originalRequest._retry = true;

      let access;
      try {
        access = await refreshToken();
      } catch (refreshError) {
        // Only end the session when the server rejects the token; a network
        // problem should not log the user out.
        if (refreshError.response?.status === 401) {
          clearSession();
          window.location.href = '/login';
        }
        return Promise.reject(refreshError);
      }

      originalRequest.headers.Authorization = `Bearer ${access}`;
      return api(originalRequest);
    }

    return Promise.reject(error);
  }
);

// Auth helper functions
export const fetchCurrentUser = async () => {
  const { data } = await api.get('/accounts/users/me/');
  localStorage.setItem('user', JSON.stringify(data));
  return data;
};

export const login = async (username, password) => {
  try {
    const response = await axios.post(
      `${API_BASE}/token/`,
      { username, password }
    );
    
    const { access, refresh } = response.data;
    localStorage.setItem('access_token', access);
    localStorage.setItem('refresh_token', refresh);
    
    return await fetchCurrentUser();
  } catch (error) {
    throw error.response?.data || { detail: 'Login failed' };
  }
};

export const register = async (userData) => {
  try {
    const response = await api.post('/accounts/users/', userData);
    return response.data;
  } catch (error) {
    throw error.response?.data || { detail: 'Registration failed' };
  }
};

export const logout = async () => {
  // Best-effort server-side blacklist of the refresh token.
  const refresh = localStorage.getItem('refresh_token');
  if (refresh) {
    try {
      await api.post('/accounts/auth/logout/', { refresh });
    } catch (err) {
      // Network/server issue — proceed with local cleanup anyway.
      // The token will still expire naturally per JWT lifetime.
      // eslint-disable-next-line no-console
      console.warn('Server-side logout failed; clearing local session.', err);
    }
  }
  clearSession();
  window.location.href = '/login';
};

export const getCurrentUser = () => {
  const userStr = localStorage.getItem('user');
  return userStr ? JSON.parse(userStr) : null;
};

export const isAuthenticated = () => {
  return !!localStorage.getItem('access_token');
};

export default api;

