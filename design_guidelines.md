# Design Guidelines: Multi-Device Audio Sync Platform

## Design Approach
**Reference-Based Approach**: Drawing inspiration from Spotify's interface design with BeatSync.gg's functionality focus. This creates a familiar audio-centric experience while emphasizing real-time collaboration and device management.

## Core Design Elements

### Color Palette
**Dark Mode Primary** (default):
- Background: 240 6% 10%
- Surface: 240 4% 16% 
- Primary: 142 71% 45% (vibrant green for sync status)
- Text: 0 0% 98%

**Light Mode**:
- Background: 0 0% 98%
- Surface: 0 0% 100%
- Primary: 142 86% 28%
- Text: 240 10% 4%

**Status Colors**:
- Success/Connected: 142 71% 45%
- Warning/Buffering: 45 93% 47%
- Error/Disconnected: 0 84% 60%

### Typography
- **Primary**: Inter (Google Fonts) - clean, technical feel
- **Display**: Space Grotesk for headers and room codes
- **Sizes**: text-sm (14px), text-base (16px), text-lg (18px), text-xl (20px), text-2xl (24px)

### Layout System
**Spacing Units**: Tailwind 2, 4, 6, 8, 12, 16
- Consistent p-4, m-6, gap-8 throughout
- Card padding: p-6
- Section spacing: space-y-8

### Component Library

**Navigation**:
- Fixed top bar with logo, room code display, and connection status
- Minimal sidebar for device list (collapsible on mobile)

**Core Components**:
- **Room Cards**: Rounded corners (rounded-xl), subtle shadows, hover states
- **Device Grid**: Interactive draggable cards with real-time position updates
- **Audio Controls**: Large, accessible play/pause, volume sliders with visual feedback
- **Connection Status**: Prominent indicators with color-coded states
- **Room Code Input**: Large, centered input with easy-to-read monospace font

**Data Displays**:
- **Device List**: Compact cards showing device name, connection quality, volume
- **Sync Status**: Real-time latency display with millisecond precision
- **Audio Source**: Current playing application/source with metadata

**Forms**:
- **Room Creation**: Simple modal with room name and privacy settings
- **Device Settings**: Quick access panel for audio device selection

### Key Visual Patterns

**Hero Section** (Landing):
- Large background gradient (142 71% 45% to 240 6% 10%)
- Central room code input with prominent "Join Room" button
- No large hero image - focus on functionality

**Real-time Feedback**:
- Pulsing animations for active sync status
- Smooth transitions for device position changes
- Live audio waveform visualization (subtle, non-distracting)

**Spatial Interface**:
- Grid-based device positioning with snap-to-grid
- Distance-based opacity for volume visualization
- Clean connection lines between synchronized devices

### Accessibility & Interaction
- High contrast mode support
- Keyboard navigation for all device management
- Screen reader announcements for connection status changes
- Touch-friendly drag interactions on mobile
- Large tap targets (minimum 44px) for all controls

This design emphasizes real-time collaboration, technical precision, and audio-focused functionality while maintaining the clean, professional aesthetic users expect from modern audio applications.