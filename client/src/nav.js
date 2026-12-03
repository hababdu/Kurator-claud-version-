import { createContext, useContext } from 'react';

export const Nav = createContext({ push() {}, pop() {}, setTab() {} });
export const useNav = () => useContext(Nav);
