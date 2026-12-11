import { z } from 'zod';
import { Model } from '@/lib/core';

/** One entry of a branch's file tree. */
export class TreeEntry extends Model({ path: z.string(), type: z.string() }) {}

/** The files of a branch, as GitHub lists them. */
export class Tree extends Model({ tree: z.array(TreeEntry.schema) }) {}
