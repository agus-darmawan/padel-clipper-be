import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '@config/env.js';
import express, {
  type Handler,
  type NextFunction,
  type Request,
  type Response,
} from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const uploadPath = path.join(__dirname, '../../uploads');

export const uploadHeadersMiddleware: Handler = (
  _req: Request,
  res: Response,
  next: NextFunction,
) => {
  res.setHeader('Access-Control-Allow-Origin', env.cors.origin);
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  next();
};

// Helper function to detect mobile devices
const isMobileDevice = (userAgent: string): boolean => {
  return /Mobile|Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
    userAgent,
  );
};

// Helper function to detect Safari specifically
const isSafari = (userAgent: string): boolean => {
  return (
    /Safari/i.test(userAgent) &&
    !/Chrome|Chromium|CriOS|FxiOS|EdgiOS/i.test(userAgent)
  );
};

// Helper function to detect iOS Safari specifically
const isIOSSafari = (userAgent: string): boolean => {
  return (
    /iPhone|iPad|iPod/i.test(userAgent) &&
    /Safari/i.test(userAgent) &&
    !/CriOS|FxiOS|EdgiOS/i.test(userAgent)
  );
};

// Helper function to get file MIME type
const getVideoMimeType = (filePath: string): string => {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.mp4':
      return 'video/mp4';
    case '.webm':
      return 'video/webm';
    case '.ogg':
      return 'video/ogg';
    default:
      return 'application/octet-stream';
  }
};

export const streamVideoMiddleware: Handler = (req, res, next) => {
  const filePath = path.join(uploadPath, req.path);

  if (!fs.existsSync(filePath)) {
    return res.status(404).send('File not found');
  }

  if (!filePath.match(/\.(mp4|webm|ogg)$/i)) {
    return next();
  }

  const userAgent = req.headers['user-agent'] || '';
  const isMobile = isMobileDevice(userAgent);
  const isSafariBrowser = isSafari(userAgent);
  const isIOSSafariBrowser = isIOSSafari(userAgent);
  const fileName = path.basename(filePath);
  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const range = req.headers.range;

  // Check query parameters for behavior override
  const forceDownload = req.query.download === 'true';
  const forceStream = req.query.stream === 'true';

  // Special handling for Safari - Safari iOS has issues with forced downloads
  let shouldDownload: boolean;

  if (forceDownload && !isIOSSafariBrowser) {
    // Force download except on iOS Safari (it's problematic)
    shouldDownload = true;
  } else if (forceStream) {
    // Force stream
    shouldDownload = false;
  } else if (isIOSSafariBrowser) {
    // iOS Safari: always stream unless explicitly forced to download AND we use a workaround
    shouldDownload = forceDownload;
  } else {
    // Other mobile browsers: default to download
    shouldDownload = isMobile;
  }

  // Handle download requests
  if (shouldDownload) {
    // Special handling for iOS Safari download
    if (isIOSSafariBrowser) {
      // For iOS Safari, we need to be more aggressive with headers
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${fileName}"`,
      );
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Description', 'File Transfer');
      res.setHeader('Content-Transfer-Encoding', 'binary');
      res.setHeader('Content-Length', fileSize);
      res.setHeader(
        'Cache-Control',
        'no-cache, no-store, must-revalidate, post-check=0, pre-check=0',
      );
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');

      // Additional headers that help iOS Safari
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'");
    } else {
      // Standard download headers for other browsers
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${fileName}"`,
      );
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Length', fileSize);
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    }

    const stream = fs.createReadStream(filePath);

    stream.on('error', (error) => {
      console.error('Download stream error:', error);
      if (!res.headersSent) {
        res.status(500).send('Internal Server Error');
      }
    });

    stream.pipe(res);
    return;
  }

  // Handle streaming for video playback
  if (!range) {
    // Safari requires Accept-Ranges header even for non-range requests
    const headers: Record<string, string | number> = {
      'Content-Type': getVideoMimeType(filePath),
      'Content-Length': fileSize,
      'Accept-Ranges': 'bytes',
    };

    // Safari-specific headers for better video handling
    if (isSafariBrowser) {
      headers['Cache-Control'] = 'public, max-age=3600'; // Shorter cache for Safari
      headers['X-Content-Type-Options'] = 'nosniff';
    } else {
      headers['Cache-Control'] = 'public, max-age=31536000';
    }

    // Set headers
    Object.entries(headers).forEach(([key, value]) => {
      res.setHeader(key, value);
    });

    const stream = fs.createReadStream(filePath);

    stream.on('error', (error) => {
      console.error('Stream error:', error);
      if (!res.headersSent) {
        res.status(500).send('Internal Server Error');
      }
    });

    stream.pipe(res);
    return;
  }

  // Handle range requests for video streaming
  const parts = range.replace(/bytes=/, '').split('-');
  const start = parseInt(parts[0] || '0', 10);
  const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;

  // Validate range
  if (start >= fileSize || end >= fileSize || start > end) {
    res.status(416).setHeader('Content-Range', `bytes */${fileSize}`);
    res.send('Range Not Satisfiable');
    return;
  }

  const chunkSize = end - start + 1;

  // Headers for partial content
  const partialHeaders: Record<string, string | number> = {
    'Content-Range': `bytes ${start}-${end}/${fileSize}`,
    'Accept-Ranges': 'bytes',
    'Content-Length': chunkSize,
    'Content-Type': getVideoMimeType(filePath),
  };

  // Safari-specific adjustments for range requests
  if (isSafariBrowser) {
    partialHeaders['Cache-Control'] = 'public, max-age=3600';
    partialHeaders['X-Content-Type-Options'] = 'nosniff';
    // Safari sometimes needs these for proper video handling
    partialHeaders['Connection'] = 'keep-alive';
  } else {
    partialHeaders['Cache-Control'] = 'public, max-age=31536000';
  }

  // Send partial content
  res.writeHead(206, partialHeaders);

  const stream = fs.createReadStream(filePath, { start, end });

  stream.on('error', (error) => {
    console.error('Range stream error:', error);
    if (!res.headersSent) {
      res.status(500).send('Internal Server Error');
    }
  });

  stream.pipe(res);
};

export const uploadStatic: Handler = express.static(uploadPath, {
  // Enhanced static file serving options
  maxAge: '1y', // Cache static files for 1 year
  etag: true,
  lastModified: true,
  // Add custom handling for video files
  setHeaders: (res, path) => {
    // Check if it's a video file
    if (path.match(/\.(mp4|webm|ogg)$/i)) {
      // Let streamVideoMiddleware handle video files
      return;
    }
    // Default headers for other files
    res.setHeader('Cache-Control', 'public, max-age=31536000');
  },
});
