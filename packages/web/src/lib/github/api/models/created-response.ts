import { z } from 'zod';
import { Model } from '@/lib/core';

/** The answer to creating something: only its id is read. */
export class Created extends Model({ id: z.number() }) {}
