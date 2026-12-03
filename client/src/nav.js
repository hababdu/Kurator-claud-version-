import { createContext, useContext } from 'react';

export const Nav = createContext({ push() {}, pop() {} });
export const useNav = () => useContext(Nav);
