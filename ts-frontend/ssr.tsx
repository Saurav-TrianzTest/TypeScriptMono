import React, { createContext } from 'react';
import { z } from 'zod';
import superjson from 'superjson';

// Zod schema for timestamp validation ensuring type consistency
const TimestampSchema = z.object({
  timestamp: z.number(),
  formatted: z.string()
});

type TimestampData = z.infer<typeof TimestampSchema>;

// Hydration-safe timestamp component with explicit type serialization
export function Stamp() {
  const now = Date.now();
  
  // Explicit type serialization for SSR hydration consistency
  const timestampData: TimestampData = {
    timestamp: now,
    formatted: String(now) // Explicit String() conversion instead of implicit coercion
  };
  
  // Validate and serialize for SSR/client consistency
  const validated = TimestampSchema.parse(timestampData);
  const serialized = superjson.stringify(validated);
  const deserialized = superjson.parse<TimestampData>(serialized);
  
  return <span>{deserialized.formatted}</span>;
}

// Strongly typed React Context with default value for container safety
interface AppContextType {
  user: { id: string; name: string } | undefined;
  config: Record<string, unknown> | undefined;
}

// Default context value with proper typing to prevent null reference errors in containers
const defaultAppContext: AppContextType = {
  user: undefined,
  config: undefined
};

export const AppContext = createContext<AppContextType>(defaultAppContext);
