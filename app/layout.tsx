import type { Metadata } from 'next';
import './globals.css';
import './tournament.css';
import './theme.css';
export const metadata:Metadata={title:'QuizBee | Competition control',description:'Every team. Every point. One live scoreboard.'};
export default function RootLayout({children}:Readonly<{children:React.ReactNode}>){return <html lang="en"><body>{children}</body></html>}
