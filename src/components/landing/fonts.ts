import { Geist, Geist_Mono } from "next/font/google";

// The landing pages' type: Geist for words, Geist Mono for the drawing-sheet labels.
export const sans = Geist({ subsets: ["latin"], weight: ["300", "400", "500"], variable: "--lp-sans" });
export const mono = Geist_Mono({ subsets: ["latin"], weight: "400", variable: "--lp-mono" });
