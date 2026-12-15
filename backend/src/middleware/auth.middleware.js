import { verifyToken } from '../services/auth.service.js';

export function authenticateJWT(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing or invalid token' });
  }

  const token = authHeader.split(' ')[1];
  const payload = verifyToken(token);
  if (!payload) {
    return res.status(401).json({ error: 'Unauthorized: Token is expired or invalid' });
  }

  req.user = payload;
  next();
}

export function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Forbidden: Admin access required' });
  }
  next();
}

export function requireClient(req, res, next) {
  if (!req.user || (req.user.role !== 'client' && req.user.role !== 'admin')) {
    return res.status(403).json({ error: 'Forbidden: Client access required' });
  }
  next();
}
