import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import type {
  CreateIssueParams,
  SearchDocsParams,
  ToolDefinition,
} from '../types.js';
import { retrieveContext } from '../rag/retriever.js';
import { TOOL_DEFINITIONS } from '../tools/definitions.js';
import { executeTool } from '../tools/executor.js';

const SEARCH_DOCS_TOOL: ToolDefinition = {
  name: 'search_docs',
  description:
    'Busca información en la documentación ingestada usando búsqueda semántica. ' +
    'Úsala cuando el usuario pregunta sobre cómo usar una API, conceptos del sistema, ' +
    'o cualquier información que podría estar en los docs técnicos del proyecto. ' +
    'Requiere que los documentos estén cargados con el comando /ingest. ' +
    'Retorna los fragmentos más relevantes con su fuente y sección.',
  input_schema: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        description: 'La pregunta o tema a buscar en la documentación.',
      },
      top_k: {
        type: 'number',
        description:
          'Número de fragmentos a recuperar (default: 5, máximo: 10).',
      },
    },
    required: ['query'],
  },
};

const CREATE_ISSUE_TOOL: ToolDefinition = {
  name: 'create_issue',
  description:
    'Crea un issue o tarea en el directorio ./issues/ del proyecto. ' +
    'Úsala cuando el usuario quiera reportar un bug, registrar una mejora, ' +
    'o crear una tarea de seguimiento. ' +
    'Los issues se guardan como archivos Markdown con numeración automática.',
  input_schema: {
    type: 'object',
    properties: {
      title: {
        type: 'string',
        description: 'Título conciso del issue.',
      },
      description: {
        type: 'string',
        description: 'Descripción detallada del problema o tarea.',
      },
      labels: {
        type: 'array',
        items: { type: 'string' },
        description:
          "Etiquetas opcionales (ej: ['bug', 'enhancement', 'documentation']).",
      },
      priority: {
        type: 'string',
        enum: ['low', 'medium', 'high'],
        description: 'Prioridad del issue (default: medium).',
      },
    },
    required: ['title', 'description'],
  },
};

async function executeSearchDocs(params: SearchDocsParams): Promise<string> {
  try {
    const topK = Math.min(params.top_k ?? 5, 10);
    const chunks = await retrieveContext(params.query, topK);

    if (chunks.length === 0) {
      return (
        'No se encontraron documentos relevantes para esta consulta ' +
        'Asegurate de haber ingestado la documentacion con el comando /ingest'
      );
    }

    const results = chunks
      .map(({ content, metadata: { source, heading }, score }) => {
        const scoreFormatted = (score * 100).toFixed(0);
        return `[FUENTE: ${source} | Seccion: ${heading} | Relevancia: ${scoreFormatted}%\n${content}]`;
      })
      .join('\n\n---\n\n');

    return `Se encontraron ${chunks.length} fragmentos relevantes:\n\n${results}`;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return `Error al buscar en la documentacion: ${message}`;
  }
}

async function executeCreateIssue(params: CreateIssueParams): Promise<string> {
  try {
    const issuesDir = './issues';
    await fs.mkdir(issuesDir, { recursive: true });

    const existingFiles = await fs.readdir(issuesDir);
    const existingIssues = existingFiles.filter((file) => file.endsWith('.md'));
    const issueNumber = existingIssues.length + 1;

    const formattedNumber = String(issueNumber).padStart(3, '0');
    const fileName = `issue-${formattedNumber}.md`;
    const fullPath = path.join(issuesDir, fileName);

    const date = new Date().toISOString().substring(0, 10);
    const formattedLabels = params.labels?.join(', ') ?? 'sin etiquetas';
    const priority = params.priority ?? 'medium';

    const content = `# Issue #${formattedNumber}: ${params.title}
      ## Metadata
      - **Fecha:** ${date}
      - **Prioridad:** ${priority}
      - **Etiquetas:** ${formattedLabels}
      - **Estado:** abierto
      ## Descripción
      ${params.description}
      ---
      *Issue creado automáticamente por DevAssistant*
    `;

    await fs.writeFile(fullPath, content.trim(), 'utf-8');

    return `Issue creado exitosamente: ${fullPath}\nTitulo: ${params.title}`;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return `Error al crear el issue: ${message}`;
  }
}

export const ALL_TOOL_DEFINITIONS: ToolDefinition[] = [
  ...TOOL_DEFINITIONS,
  SEARCH_DOCS_TOOL,
  CREATE_ISSUE_TOOL,
];

export async function executeAnyTool(
  name: string,
  params: Record<string, unknown>
): Promise<string> {
  switch (name) {
    case 'list_files':
    case 'read_files':
    case 'search_code':
      return executeTool(name, params);

    case 'search_docs':
      return executeSearchDocs(params as unknown as SearchDocsParams);

    case 'create_issue':
      return executeCreateIssue(params as unknown as CreateIssueParams);

    default:
      return `Error: tool desconocida "${name}". Tools disponibles: ${ALL_TOOL_DEFINITIONS.map(({ name }) => name).join(', ')}`;
  }
}
