import fs from 'node:fs/promises';
import path from 'node:path';
import { TOOL_NAMES } from './definitions.js';

const PROJECT_ROOT = process.cwd();
const MAX_FILE_SIZE = 50_000;
const MAX_SEARCH_RESULTS = 20;
const CONTEXT_LINES = 2;

function resolveSecurePath(targetPath: string): string | null {
  const absolutePath = path.resolve(PROJECT_ROOT, targetPath);
  const projectWithSep = PROJECT_ROOT + path.sep;

  if (
    !absolutePath.startsWith(projectWithSep) &&
    absolutePath !== PROJECT_ROOT
  ) {
    return null;
  }

  return absolutePath;
}

async function collectFiles(
  dirPath: string,
  extension?: string
): Promise<string[]> {
  const results: string[] = [];
  let entries;

  try {
    entries = await fs.readdir(dirPath, { withFileTypes: true });
  } catch {
    return results;
  }

  const excludedDirectories = new Set([
    'node_modules',
    '.git',
    'dist',
    'build',
  ]);

  for (const entry of entries) {
    if (excludedDirectories.has(entry.name)) {
      continue;
    }

    const fullPath = path.join(dirPath, entry.name);

    if (entry.isDirectory()) {
      const subFiles = await collectFiles(fullPath, extension);
      results.push(...subFiles);
    } else if (entry.isFile()) {
      if (!extension || entry.name.endsWith(extension)) {
        results.push(fullPath);
      }
    }
  }

  return results;
}

async function executeListFiles({
  path: searchPath,
  extension,
}: {
  path: string;
  extension?: string;
}): Promise<string> {
  const securePath = resolveSecurePath(searchPath);

  if (!securePath) {
    return `Error de seguridad: la ruta ${searchPath} está fuera del directorio del proyecto.`;
  }

  try {
    const stat = await fs.stat(securePath);

    if (!stat.isDirectory()) {
      return `Error: la ruta ${searchPath} no es un directorio.`;
    }
  } catch {
    return `Error: el directorio ${searchPath} no existe o no se puede acceder.`;
  }

  const files = await collectFiles(securePath, extension);

  if (files.length === 0) {
    const filterFile = extension ? ` con extensión ${extension}` : '';
    return `No se encontraron archivos${filterFile} en el directorio ${searchPath}`;
  }

  const relativePaths = files.map((file) => path.relative(PROJECT_ROOT, file));
  return relativePaths.join('\\n');
}

async function executeReadFile({
  file_path: searchPath,
}: {
  file_path: string;
}): Promise<string> {
  const securePath = resolveSecurePath(searchPath);

  if (!securePath) {
    return `Error de seguridad: la ruta ${searchPath} está fuera del directorio del proyecto.`;
  }

  try {
    const stat = await fs.stat(securePath);

    if (stat.isDirectory()) {
      return `Error: la ruta ${searchPath} es un directorio, debe ser un archivo.`;
    }

    if (stat.size > MAX_FILE_SIZE) {
      return (
        `Archivo demasiado grande (${stat.size} bytes).` +
        ` Considera leer una sección en especifico.`
      );
    }

    const content = await fs.readFile(securePath, 'utf-8');

    if (content.length > MAX_FILE_SIZE) {
      return content.slice(0, MAX_FILE_SIZE) + '\\n\\n... [archivo truncado]';
    }

    return content;
  } catch (error) {
    const err = error as NodeJS.ErrnoException;

    if (err.code === 'ENOENT') {
      return `Error: el archivo ${searchPath} no existe.`;
    }

    return `Error al leer el archivo ${searchPath}.`;
  }
}

async function executeSearchCode({
  pattern,
  path: searchPath = '.',
  file_extension,
}: {
  pattern: string;
  path?: string;
  file_extension?: string;
}): Promise<string> {
  const securePath = resolveSecurePath(searchPath);

  if (!securePath) {
    return `Error de seguridad: la ruta ${searchPath} está fuera del directorio del proyecto.`;
  }

  const files = await collectFiles(securePath, file_extension);
  const results: string[] = [];
  let totalMatches = 0;

  for (const file of files) {
    if (totalMatches >= MAX_SEARCH_RESULTS) break;

    let content: string;

    try {
      content = await fs.readFile(file, 'utf-8');
    } catch {
      continue;
    }

    const lines = content.split('\n');
    const relativePath = path.relative(PROJECT_ROOT, file);

    for (let i = 0; i < lines.length; i++) {
      if (totalMatches >= MAX_SEARCH_RESULTS) break;

      const line = lines[i] ?? '';

      if (!line.includes(pattern)) continue;

      totalMatches++;

      const contextBlock: string[] = [];
      const startLine = Math.max(0, i - CONTEXT_LINES);
      const endLine = Math.min(lines.length - 1, i + CONTEXT_LINES);

      for (let j = startLine; j <= endLine; j++) {
        const contextLine = lines[j] ?? '';
        const lineNumber = j + 1;
        const prefix = j === i ? '>' : '';

        contextBlock.push(
          `${prefix} ${relativePath}: ${lineNumber}: ${contextLine}`
        );
      }

      results.push(contextBlock.join('\n'));
    }
  }

  if (results.length === 0) {
    return `Sin coincidencias para el patrón ${pattern}`;
  }

  const displayedMatches = Math.min(totalMatches, MAX_SEARCH_RESULTS);
  const header = `Concidencias: ${displayedMatches}\n\n`;

  return header + results.join('\n\n');
}

export async function executeTool(
  name: string,
  params: Record<string, unknown>
): Promise<string> {
  switch (name) {
    case TOOL_NAMES.LIST_FILES: {
      const parsedParams = params as { path?: unknown; extension?: unknown };

      if (typeof parsedParams.path !== 'string') {
        return 'Error: el parametro path es requerido y debe ser string.';
      }

      return executeListFiles({
        path: parsedParams.path,
        extension:
          typeof parsedParams.extension === 'string'
            ? parsedParams.extension
            : undefined,
      });
    }

    case TOOL_NAMES.READ_FILE: {
      const parsedParams = params as { file_path?: unknown };

      if (typeof parsedParams.file_path !== 'string') {
        return 'Error: el parametro file_path es requerido y debe ser string.';
      }

      return executeReadFile({
        file_path: parsedParams.file_path,
      });
    }

    case TOOL_NAMES.SEARCH_CODE: {
      const parsedParams = params as {
        pattern?: unknown;
        path?: unknown;
        file_extension?: unknown;
      };

      if (typeof parsedParams.pattern !== 'string') {
        return 'Error: el parametro pattern es requerido y debe ser string.';
      }

      return executeSearchCode({
        pattern: parsedParams.pattern,
        path:
          typeof parsedParams.path === 'string' ? parsedParams.path : undefined,
        file_extension:
          typeof parsedParams.file_extension === 'string'
            ? parsedParams.file_extension
            : undefined,
      });
    }

    default:
      return `Error: tool desconocida ${name}. Tools disponibles: ${TOOL_NAMES.LIST_FILES}, ${TOOL_NAMES.READ_FILE}, ${TOOL_NAMES.SEARCH_CODE}.`;
  }
}
