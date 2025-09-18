import { ThemeProvider, useTheme } from '../ThemeProvider';
import { Button } from "@/components/ui/button";
import { Moon, Sun } from "lucide-react";

function ThemeToggleExample() {
  const { theme, setTheme } = useTheme();

  return (
    <div className="p-8 space-y-4">
      <h2 className="text-2xl font-bold">Theme Provider Example</h2>
      <p className="text-muted-foreground">Current theme: {theme}</p>
      <div className="flex space-x-2">
        <Button 
          variant="outline" 
          onClick={() => setTheme("light")}
          className="flex items-center space-x-2"
        >
          <Sun className="h-4 w-4" />
          <span>Light</span>
        </Button>
        <Button 
          variant="outline" 
          onClick={() => setTheme("dark")}
          className="flex items-center space-x-2"
        >
          <Moon className="h-4 w-4" />
          <span>Dark</span>
        </Button>
        <Button 
          variant="outline" 
          onClick={() => setTheme("system")}
        >
          System
        </Button>
      </div>
    </div>
  );
}

export default function ThemeProviderExample() {
  return (
    <ThemeProvider>
      <ThemeToggleExample />
    </ThemeProvider>
  );
}