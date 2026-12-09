import { Inter, Space_Grotesk } from "next/font/google";

// The module's own look, as in the design: Space Grotesk for headings and the
// big numbers, Inter for the rest. Both set CSS variables on the module's root.
export const display = Space_Grotesk({ weight: ["500", "600", "700"], subsets: ["latin"], variable: "--font-zf-display", display: "swap" });
export const body = Inter({ weight: ["400", "500", "600"], subsets: ["latin"], variable: "--font-zf-body", display: "swap" });
export const fontVariables = `${display.variable} ${body.variable}`;
