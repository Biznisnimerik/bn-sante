// Pwen antre apèsi a: pa gen Supabase, pa gen service worker.
import { start } from '../src/main.js';
import { createPreviewBackend } from '../src/data/preview-backend.js';
start(createPreviewBackend, { preview: true });
