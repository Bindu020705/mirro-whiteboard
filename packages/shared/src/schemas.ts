import { z } from 'zod';
import { BOARD_OBJECT_TYPES, ROLES } from './types.js';

export const roleSchema = z.enum(ROLES as unknown as [string, ...string[]]);
export const boardObjectTypeSchema = z.enum(BOARD_OBJECT_TYPES as unknown as [string, ...string[]]);

export const registerSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(80),
  email: z.string().trim().email('Valid email is required').max(160),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(1, 'Password is required'),
});

export const createWorkspaceSchema = z.object({
  name: z.string().trim().min(1, 'Workspace name is required').max(100),
  description: z.string().trim().max(400).optional(),
});

export const updateWorkspaceSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(400).optional(),
});

export const inviteMemberSchema = z.object({
  email: z.string().trim().email('Valid email is required'),
  role: z.enum(['owner', 'editor', 'commenter', 'viewer']),
});

export const updateMemberRoleSchema = z.object({
  role: z.enum(['owner', 'editor', 'commenter', 'viewer']),
});

export const createBoardSchema = z.object({
  title: z.string().trim().min(1, 'Board title is required').max(120),
  description: z.string().trim().max(500).optional(),
  templateId: z
    .enum(['blank', 'brainstorming', 'retrospective', 'user_journey', 'system_design'])
    .optional(),
});

export const updateBoardSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(500).optional(),
});

export const createShareLinkSchema = z.object({
  role: z.enum(['editor', 'commenter', 'viewer']),
  expiresInHours: z.number().int().min(1).max(24 * 365).optional(),
});

export const styleSchema = z
  .object({
    fill: z.string().max(40).optional(),
    stroke: z.string().max(40).optional(),
    strokeWidth: z.number().min(0).max(40).optional(),
    textColor: z.string().max(40).optional(),
    fontSize: z.number().min(6).max(200).optional(),
    fontWeight: z.enum(['normal', 'bold']).optional(),
    opacity: z.number().min(0).max(1).optional(),
    cornerRadius: z.number().min(0).max(100).optional(),
  })
  .optional();

export const connectorEndpointSchema = z
  .object({
    objectId: z.string().max(120).optional(),
    anchor: z.enum(['top', 'right', 'bottom', 'left', 'center']).optional(),
    x: z.number().finite(),
    y: z.number().finite(),
  })
  .optional();

export const createObjectSchema = z.object({
  id: z.string().min(1).max(120).optional(),
  type: z.enum(['sticky', 'rect', 'ellipse', 'text', 'connector', 'frame']),
  x: z.number().finite(),
  y: z.number().finite(),
  w: z.number().finite().min(0).max(50000).default(200),
  h: z.number().finite().min(0).max(50000).default(100),
  text: z.string().max(10000).optional(),
  title: z.string().max(200).optional(),
  style: styleSchema,
  from: connectorEndpointSchema,
  to: connectorEndpointSchema,
  points: z.array(z.number().finite()).max(100).optional(),
  zIndex: z.number().int().optional(),
  rotation: z.number().finite().optional(),
  parentId: z.string().max(120).optional(),
});

export const updateObjectSchema = z
  .object({
    type: z.enum(['sticky', 'rect', 'ellipse', 'text', 'connector', 'frame']).optional(),
    x: z.number().finite().optional(),
    y: z.number().finite().optional(),
    w: z.number().finite().min(0).max(50000).optional(),
    h: z.number().finite().min(0).max(50000).optional(),
    text: z.string().max(10000).optional(),
    title: z.string().max(200).optional(),
    style: styleSchema,
    from: connectorEndpointSchema,
    to: connectorEndpointSchema,
    points: z.array(z.number().finite()).max(100).optional(),
    zIndex: z.number().int().optional(),
    rotation: z.number().finite().optional(),
    parentId: z.string().max(120).nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export const createCommentSchema = z.object({
  objectId: z.string().max(120).nullable().optional(),
  parentId: z.string().max(120).nullable().optional(),
  body: z.string().trim().min(1, 'Comment cannot be empty').max(4000),
  mentions: z.array(z.string().max(120)).max(50).optional(),
});

export const createAIJobSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('cluster_stickies'),
    selectedIds: z.array(z.string().min(1).max(120)).min(2, 'Select at least 2 sticky notes').max(200),
  }),
  z.object({
    type: z.literal('text_to_diagram'),
    prompt: z.string().trim().min(5, 'Describe the diagram you want to generate').max(2000),
    anchorX: z.number().finite().optional(),
    anchorY: z.number().finite().optional(),
  }),
  z.object({
    type: z.literal('board_summary'),
    writeToBoard: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('critique_design'),
  }),
  z.object({
    type: z.literal('extract_action_items'),
  }),
]);

// Strict validation schemas for LLM structured outputs
export const aiClusterOutputSchema = z.object({
  clusters: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(80),
        color: z.string().max(30).optional(),
        noteIds: z.array(z.string().min(1)).min(1),
      })
    )
    .min(1)
    .max(20),
});

export const aiDiagramOutputSchema = z.object({
  title: z.string().trim().max(120).optional(),
  nodes: z
    .array(
      z.object({
        tempId: z.string().min(1).max(60),
        type: z.enum(['rect', 'ellipse', 'sticky', 'text', 'frame']),
        label: z.string().trim().min(1).max(200),
        x: z.number().finite().min(-10000).max(10000),
        y: z.number().finite().min(-10000).max(10000),
        w: z.number().finite().min(40).max(2000),
        h: z.number().finite().min(30).max(2000),
        fill: z.string().max(30).optional(),
        stroke: z.string().max(30).optional(),
      })
    )
    .min(1)
    .max(40),
  edges: z
    .array(
      z.object({
        fromTempId: z.string().min(1).max(60),
        toTempId: z.string().min(1).max(60),
        label: z.string().max(120).optional(),
      })
    )
    .max(80),
});

export const aiSummaryOutputSchema = z.object({
  overview: z.string().trim().min(1).max(2000),
  themes: z.array(z.string().trim().min(1).max(200)).max(20),
  decisions: z.array(z.string().trim().min(1).max(400)).max(20),
  actionItems: z
    .array(
      z.object({
        task: z.string().trim().min(1).max(400),
        owner: z
          .string()
          .max(100)
          .nullable()
          .optional()
          .transform((v) => v ?? undefined),
        priority: z
          .enum(['low', 'medium', 'high'])
          .nullable()
          .optional()
          .transform((v) => v ?? 'medium'),
      })
    )
    .max(30),
  openQuestions: z.array(z.string().trim().min(1).max(400)).max(20),
});

export const aiCritiqueOutputSchema = z.object({
  summary: z.string().trim().min(1).max(1200),
  findings: z
    .array(
      z.object({
        objectId: z.string().max(120).nullable().optional(),
        severity: z.enum(['info', 'warning', 'critical']).default('info'),
        category: z.string().trim().min(1).max(60).default('Architecture'),
        comment: z.string().trim().min(1).max(1200),
      })
    )
    .min(1)
    .max(12),
});

export const aiActionItemsOutputSchema = z.object({
  actionItems: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(160),
        description: z.string().trim().max(1000).default(''),
        suggestedAssignee: z.string().trim().max(120).nullable().optional().transform((v) => v || null),
        priority: z.enum(['low', 'medium', 'high']).default('medium'),
        dueDate: z.string().trim().max(40).nullable().optional().transform((v) => v || null),
        sourceObjectId: z.string().trim().max(120).nullable().optional().transform((v) => v || null),
        reason: z.string().trim().max(400).default('Identified as a follow-up action.'),
      })
    )
    .max(25),
});

export const createActionItemsSchema = z.object({
  items: z
    .array(
      z.object({
        title: z.string().trim().min(1, 'Title is required').max(160),
        description: z.string().trim().max(1000).optional().default(''),
        assigneeId: z.string().trim().max(80).nullable().optional(),
        priority: z.enum(['low', 'medium', 'high']).optional().default('medium'),
        dueDate: z.string().trim().max(40).nullable().optional(),
        sourceObjectIds: z.array(z.string().max(120)).max(10).optional().default([]),
      })
    )
    .min(1)
    .max(25),
});

export const updateActionItemSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  description: z.string().trim().max(1000).optional(),
  assigneeId: z.string().trim().max(80).nullable().optional(),
  priority: z.enum(['low', 'medium', 'high']).optional(),
  dueDate: z.string().trim().max(40).nullable().optional(),
  status: z.enum(['todo', 'in_progress', 'done']).optional(),
});

export const createVersionSchema = z.object({
  label: z.string().trim().min(1).max(120).optional(),
});
