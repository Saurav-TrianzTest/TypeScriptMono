// Typed Redux state with serialization guards for container safety
export interface User {
  id: string;
  name: string;
  email: string;
}

export interface CartItem {
  productId: string;
  quantity: number;
  price: number;
}

export interface Cart {
  items: CartItem[];
  total: number;
}

export interface RootState { 
  user: User | null; 
  cart: Cart | null; 
}

export const initialState: RootState = { user: null, cart: null };

// Action types
export interface Action {
  type: string;
  payload?: unknown;
}

// Typed reducer with strict state management
export function reducer(state: RootState = initialState, action: Action): RootState {
  // Serialization check: ensure state remains serializable for container persistence
  if (process.env.NODE_ENV !== 'production') {
    checkSerializable(state);
  }
  
  switch (action.type) {
    case 'SET_USER':
      return { ...state, user: action.payload as User };
    case 'SET_CART':
      return { ...state, cart: action.payload as Cart };
    case 'CLEAR_STATE':
      return initialState;
    default:
      return state;
  }
}

// Serialization guard middleware for ECS Fargate container safety
function checkSerializable(state: RootState): void {
  try {
    JSON.stringify(state);
  } catch (error) {
    console.error('[CONTAINER-SAFETY] Non-serializable state detected:', error);
    // CloudWatch alarm trigger point - log for ECS Fargate monitoring
    console.error('[CLOUDWATCH-ALARM] State corruption detected - memory leak risk');
  }
}

// Redux middleware for serialization checking
export const serializableCheckMiddleware = (store: any) => (next: any) => (action: Action) => {
  if (process.env.NODE_ENV !== 'production') {
    // Check action payload serializability
    if (action.payload !== undefined) {
      try {
        JSON.stringify(action.payload);
      } catch (error) {
        console.error('[CONTAINER-SAFETY] Non-serializable action payload:', action.type, error);
      }
    }
  }
  return next(action);
};
