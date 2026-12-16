# Shivagri Development Skill

## Overview
This skill provides comprehensive guidelines for developing the Shivagri farm management and soil testing application. It ensures consistent development practices, prevents production issues, and delivers a **modern, minimalist, and user-friendly** experience. Every new feature must align with the existing application's design language — always study what's already built before creating anything new.

## Technology Stack
- **Frontend**: Angular 20.3.0
- **Backend**: Node.js/Express
- **Database**: MongoDB
- **Infrastructure**: Docker, Hostinger VPS, Google Cloud Services
- **Project Management**: Linear

---

## MANDATORY CONTEXT REFERENCES (READ BEFORE EVERY TASK)

Before starting ANY task — implementation, refactor, bug fix, design, or analysis — you MUST consult the following sources for context. Do not rely on memory or assumptions; always re-read these to ground your work in the current state of the project.

### 1. `graphify-out/` — Knowledge Graph of the Codebase
- **Path**: `/Users/mahirratanpara/IdeaProjects/shiv-agri/graphify-out/`
- **Primary files to consult**:
  - `GRAPH_REPORT.md` — high-level summary of the codebase structure, modules, and relationships
  - `graph.json` — full machine-readable knowledge graph (modules, components, services, dependencies)
  - `manifest.json` — index of what the graph covers
- **Use it to**: understand existing components, services, controllers, models, and how they relate before adding or modifying code. This is the authoritative map of the codebase — consult it before guessing where something lives.

### 2. `context.md` — Project Context Document
- **Path**: `/Users/mahirratanpara/IdeaProjects/shiv-agri/context.md`
- **Use it to**: understand the project's domain, goals, current priorities, conventions, and any in-flight initiatives. This is the source of truth for "why" the project is built the way it is.

### Workflow Requirement
At the start of every new task:
1. Read `context.md` to refresh project-level context
2. Consult `graphify-out/GRAPH_REPORT.md` (and `graph.json` for deeper lookups) to understand the relevant slice of the codebase
3. Only then begin implementation, design, or analysis

If either source appears stale or contradicts what you observe in the live code, **trust the live code** and flag the discrepancy to the developer.

---

## UI/UX SKILLS

### Choose the lead skill in `AGENTS.md` first

`AGENTS.md` (repo root) says which design tool leads each kind of UI task, how to use it in this Angular app, and which checks to run. Read its "UI work" section before any UI work.

| Tool | Use it for |
| --- | --- |
| Hallmark (`hallmark`) | Designing new pages and app screens |
| unslop (`unslop:unslop`) | Improving existing screens |
| 21st (`21st:21st` and its MCP tools) | Finding references, checking UI code |
| Hairline (`hairline-create`, `hairline-adopt`) | Interactive figures for empty states, 404, onboarding |
| Astryx (website only) | Layout and component patterns. React-only, never install it |

The rules in this file still apply while those skills run. In particular, rules 4 and 6 mean: do not leave their generated files in the repo, and do not start the dev server for their rendered checks, unless the user asks.

### `ui-ux-pro-max`: guidelines for every UI task

For ALL UI/UX work — design decisions, component styling, layout planning, color/typography choices, accessibility checks, design reviews, or any task involving visual or interactive design — you MUST use the project-local `ui-ux-pro-max` skill.

- **Skill path**: `/Users/mahirratanpara/IdeaProjects/shiv-agri/.agent/skills/ui-ux-pro-max/`
- **Entry point**: `.agent/skills/ui-ux-pro-max/SKILL.md` — read this first to understand available actions, styles, palettes, and guidelines
- **Supporting assets**: `data/` (palettes, font pairings, UX guidelines, chart types) and `scripts/` (utilities)

### When to invoke
- Planning, building, designing, implementing, reviewing, fixing, improving, optimizing, enhancing, or refactoring any UI
- Choosing colors, typography, spacing, shadows, gradients, or interaction states
- Building components: buttons, modals, navbars, sidebars, cards, tables, forms, charts
- Working on any page type: dashboards, admin panels, landing pages, forms, etc.
- Accessibility, animation, and responsive layout decisions

### How to use
1. Read `/Users/mahirratanpara/IdeaProjects/shiv-agri/.agent/skills/ui-ux-pro-max/SKILL.md` to load the skill's guidance
2. Reference the `data/` directory for palettes, font pairs, and UX guidelines that match the task
3. Apply the skill's recommendations alongside the existing UI/UX patterns already in the codebase (consistency with current implementation still wins — see UX/UI Excellence section below)

**Do not freelance UI decisions when this skill is available.** It supplies the UX rules for every visual/interaction task; the lead skill from `AGENTS.md` sets the direction. Its palette and style suggestions do not override the existing look of the app.

---

## CRITICAL RULES (NON-NEGOTIABLE)

### 1. PRODUCTION SERVER ACCESS - ABSOLUTE PROHIBITION
**NEVER log into the production server under ANY circumstances.**

- This rule applies EVEN in bypass permission mode
- Always ask for explicit permission before any server access attempt
- If a task seems to require production server access, STOP and inform the user
- Suggest alternative approaches that don't involve production access
- Production server operations must be performed manually by the developer

**Example responses when server access is requested:**
```
I need to access the production server to complete this task. However, per Shivagri development 
guidelines, I am not permitted to log into production servers. 

Would you like me to:
1. Provide the exact commands you should run manually
2. Create a script you can review and execute
3. Suggest an alternative approach
```

### 2. GIT WORKFLOW - NO AUTOMATIC COMMITS OR PUSHES
**NEVER commit or push code automatically.**

- Make all code changes as requested
- Leave changes in working directory for developer review
- Wait for explicit approval before any git operations
- The developer maintains full control over commits and pushes

**Standard workflow:**
1. Make code changes
2. Show summary of changes made
3. Wait for developer to review
4. Developer commits and pushes manually

**When changes are complete, say:**
```
Changes completed. Files modified:
- src/app/components/...
- src/app/services/...

Please review the changes. When ready, you can:
git add .
git commit -m "Your commit message"
git push
```

### 3. BRANCH MANAGEMENT - TICKET-BASED WORKFLOW
**When user says "start working on ticket [TICKET_NUMBER]" or "please start working on this ticket":**

**Step-by-step protocol:**
1. Check current branch
2. Determine target branch name: `feature/[TICKET_NUMBER]` (e.g., `feature/shi36`)
3. If already on the correct branch → proceed with work
4. If NOT on the correct branch:
   ```bash
   # Save any uncommitted work
   git stash
   
   # Switch to main and pull latest
   git checkout main
   git pull origin main
   
   # Create and switch to new feature branch
   git checkout -b feature/[TICKET_NUMBER]
   
   # Restore stashed work if needed
   git stash pop
   ```

**Examples:**
- Ticket SHI-36 → Branch: `feature/shi36`
- Ticket SHI-142 → Branch: `feature/shi142`
- Already on `feature/shi36` working on SHI-36 → No branch switch needed

**Before starting work, confirm:**
```
Current branch: [branch_name]
Target branch for [TICKET_NUMBER]: feature/[ticket_number]

[If switch needed] Switching to main, pulling latest, and creating feature/[ticket_number]
[If already correct] Already on correct branch, proceeding with work.
```

### 4. NO DOCUMENTATION CREATION - ABSOLUTE RULE
**DO NOT create any documentation files (.md, .txt, README, etc.) unless EXPLICITLY requested.**

- This rule saves valuable context tokens
- NEVER create documentation automatically
- NEVER create README files, CHANGELOG files, or any markdown documentation
- NEVER generate API documentation, usage guides, or setup instructions
- Exception: ONLY create documentation when user explicitly says "create documentation for X" or "write a README for Y"

**What NOT to do:**
```
❌ Creating README.md...
❌ Creating DOCUMENTATION.md...
❌ Creating API_GUIDE.md...
❌ Creating CHANGELOG.md...
```

**What TO do:**
```
✅ Code changes completed. [Brief summary in chat]
✅ Feature implemented. [Quick list of what was done]
```

**If you think documentation would be helpful, suggest it:**
```
Changes complete. Would you like me to create documentation for this feature?
```

### 5. NO TEST CASE WRITING - ABSOLUTE RULE
**DO NOT write any test cases unless EXPLICITLY requested.**

- This rule saves valuable context tokens
- The developer will write tests manually
- NEVER create .spec.ts files
- NEVER create test files of any kind
- NEVER write unit tests, integration tests, or e2e tests
- Exception: ONLY write tests when user explicitly says "write tests for X" or "create test cases"

**Do NOT create or modify:**
- *.spec.ts files
- *.test.ts files
- *.spec.js files
- Test suites or test cases of any kind

**What to do instead:**
- Write production code only
- Ensure code is testable (but don't write the tests)
- Leave testing to the developer

### 6. NO TESTING OR RUNNING - ABSOLUTE RULE
**DO NOT perform any testing or run the application unless EXPLICITLY requested.**

- This rule saves time and context tokens
- NEVER run `npm start` or `ng serve`
- NEVER run `npm run build`
- NEVER run `npm test`
- NEVER make API calls to test functionality
- NEVER start the development server
- NEVER perform manual testing
- NEVER check if the application builds successfully
- Exception: ONLY perform testing when user explicitly says "test this" or "run the app"

**Commands to AVOID:**
```bash
❌ npm start
❌ ng serve
❌ npm run build
❌ npm test
❌ ng test
❌ npm run lint
❌ curl http://localhost:4200/api/...
❌ node server.js
```

**What TO do:**
- Write the code changes
- Show a brief summary of what was implemented
- Let the developer handle all testing and verification

**Standard completion message:**
```
✅ Implementation complete

Modified files:
- src/app/feature/component.ts
- src/app/feature/component.html

Changes:
- Added X functionality
- Updated Y logic
- Implemented Z feature

Ready for your review and testing.
```

---

## FULL-STACK IMPLEMENTATION - BACKEND REQUIRED

### **CRITICAL: ALWAYS IMPLEMENT BACKEND WITH FRONTEND**

**DO NOT implement only frontend code. Every feature requires BOTH frontend AND backend implementation.**
**While we are implementing a ticket, I want you to have a look at the Backend Description in the ticket and refer to the details and understand the big picture of the task.**
**And after understanding the task, you can design the backend architecture and DB schema on your own, no need to follow the exact API and schema mentioned in the Ticket.**
**Always Add proper logging for the Backend API Calls, and it should be extremely helpful for debugging.**

### Backend Implementation Checklist


When implementing ANY feature, ALWAYS include:

1. **✅ API Endpoints**
   - RESTful route design (GET, POST, PUT, DELETE, PATCH)
   - Request validation and sanitization
   - Proper HTTP status codes
   - Error handling middleware

2. **✅ Database Schema/Models**
   - MongoDB schemas with proper validation
   - Indexes for performance (especially for queries)
   - Relationships between collections
   - Data types and constraints

3. **✅ Business Logic & Services**
   - Service layer for reusable logic
   - Data transformation and processing
   - Validation rules
   - Error handling

4. **✅ Authentication & Authorization**
   - JWT token validation where needed
   - Role-based access control (RBAC)
   - Permission checks for operations
   - User context in requests

5. **✅ Performance Optimization**
   - Database query optimization
   - Proper indexing strategy
   - Response caching where applicable
   - Pagination for large datasets
   - Quick response times (aim for <200ms)

### Architecture Guidelines

**Backend Structure:**
```
backend/
├── routes/
│   ├── farm.routes.js          # API endpoint definitions
│   ├── soil-test.routes.js
│   └── user.routes.js
├── controllers/
│   ├── farm.controller.js      # Request handling logic
│   ├── soil-test.controller.js
│   └── user.controller.js
├── services/
│   ├── farm.service.js         # Business logic layer
│   ├── soil-test.service.js
│   └── user.service.js
├── models/
│   ├── Farm.model.js           # MongoDB schemas
│   ├── SoilTest.model.js
│   └── User.model.js
├── middleware/
│   ├── auth.middleware.js      # JWT validation
│   ├── rbac.middleware.js      # Role checking
│   └── validation.middleware.js
└── utils/
    ├── validators.js
    └── helpers.js
```

### Example Implementation Pattern

When implementing a feature like "Add Farm", include:

**1. Frontend (Angular):**
```typescript
// farm-form.component.ts
export class FarmFormComponent {
  onSubmit() {
    this.farmService.createFarm(this.farmData)
      .subscribe(...);
  }
}

// farm.service.ts
export class FarmService {
  createFarm(data: Farm) {
    return this.http.post<Farm>('/api/farms', data);
  }
}
```

**2. Backend (Node.js/Express):**
```javascript
// routes/farm.routes.js
router.post('/farms', 
  authMiddleware.verifyToken,
  rbacMiddleware.checkPermission('farm.create'),
  farmController.createFarm
);

// controllers/farm.controller.js
exports.createFarm = async (req, res) => {
  try {
    const farm = await farmService.createFarm(req.body, req.user);
    res.status(201).json(farm);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

// services/farm.service.js
exports.createFarm = async (farmData, user) => {
  // Validation
  // Business logic
  // Database operation
  const farm = new Farm({ ...farmData, createdBy: user.id });
  return await farm.save();
};

// models/Farm.model.js
const farmSchema = new Schema({
  name: { type: String, required: true, index: true },
  location: { type: String, required: true },
  area: { type: Number, required: true },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', index: true },
  createdAt: { type: Date, default: Date.now, index: true }
});
```

### Performance Optimization Examples

**1. Database Indexing:**
```javascript
// Create compound indexes for common queries
farmSchema.index({ createdBy: 1, createdAt: -1 });
farmSchema.index({ location: 1, area: 1 });
```

**2. Query Optimization:**
```javascript
// Use projection to fetch only needed fields
const farms = await Farm.find({ createdBy: userId })
  .select('name location area')
  .limit(20)
  .lean(); // Convert to plain JS object for better performance
```

**3. Pagination:**
```javascript
exports.getFarms = async (page = 1, limit = 20) => {
  const skip = (page - 1) * limit;
  const [farms, total] = await Promise.all([
    Farm.find().skip(skip).limit(limit).lean(),
    Farm.countDocuments()
  ]);
  return { farms, total, page, totalPages: Math.ceil(total / limit) };
};
```

### RBAC Implementation Pattern

**Permission-based access control:**
```javascript
// middleware/rbac.middleware.js
exports.checkPermission = (permission) => {
  return async (req, res, next) => {
    const userRole = req.user.role;
    
    const permissions = {
      admin: ['farm.create', 'farm.read', 'farm.update', 'farm.delete'],
      fieldWorker: ['farm.read', 'soil-test.create'],
      viewer: ['farm.read']
    };
    
    if (permissions[userRole]?.includes(permission)) {
      next();
    } else {
      res.status(403).json({ error: 'Insufficient permissions' });
    }
  };
};
```

### API Response Standards

**Consistent response format:**
```javascript
// Success response
{
  success: true,
  data: { ... },
  message: "Farm created successfully"
}

// Error response
{
  success: false,
  error: "Validation failed",
  details: [
    { field: "name", message: "Name is required" }
  ]
}

// Paginated response
{
  success: true,
  data: [...],
  pagination: {
    page: 1,
    limit: 20,
    total: 156,
    totalPages: 8
  }
}
```

### What to Include in Every Implementation

**When implementing a ticket, ALWAYS:**

0. ✅ **Study Existing Implementation First**
   - Browse existing components, SCSS files, and layouts in the codebase
   - Identify the established design patterns, colors, spacing, and typography
   - Ensure new work is visually and structurally consistent with what already exists

1. ✅ **Frontend Components** (Angular)
   - Component TypeScript, HTML, SCSS
   - Service for API calls
   - Models/interfaces
   - Modern, minimalist, clean UI — no unnecessary elements

2. ✅ **Backend APIs** (Node.js/Express)
   - Routes with proper middleware
   - Controllers for request handling
   - Services for business logic
   - Models with schemas and indexes

3. ✅ **Security & Permissions**
   - JWT authentication checks
   - RBAC permission validation
   - Input validation and sanitization

4. ✅ **Performance Considerations**
   - Database indexes on frequently queried fields
   - Efficient queries (projections, lean())
   - Pagination for lists
   - Caching strategy if applicable

### Common Implementation Mistakes to AVOID

❌ **DON'T**: Create only frontend without corresponding backend
❌ **DON'T**: Skip authentication/authorization checks
❌ **DON'T**: Forget to add database indexes
❌ **DON'T**: Return entire documents when only few fields needed
❌ **DON'T**: Skip input validation
❌ **DON'T**: Use inefficient queries (N+1 problems)
❌ **DON'T**: Introduce new UI patterns without checking existing ones first
❌ **DON'T**: Build cluttered, busy, or visually noisy interfaces
❌ **DON'T**: Add unnecessary UI elements — if it doesn't serve a clear purpose, remove it

✅ **DO**: Implement complete full-stack feature
✅ **DO**: Add proper RBAC checks
✅ **DO**: Optimize queries with indexes and projections
✅ **DO**: Validate all inputs
✅ **DO**: Return consistent API responses
✅ **DO**: Think about performance from the start
✅ **DO**: Study existing components/styles before building new UI
✅ **DO**: Keep interfaces clean, minimal, and focused on the task at hand

---

## UX/UI EXCELLENCE - NON-NEGOTIABLE STANDARDS

### Design Philosophy
Shivagri's UX must be **top-of-the-game** with **ZERO compromise** on quality. The design language is **modern, minimalist, and ultra user-friendly**. Every screen should feel clean, uncluttered, and purposeful — no visual noise, no unnecessary elements, no bloated layouts.

**CRITICAL: ALWAYS refer to the currently implemented UI/UX patterns before building any new feature.** Study existing components, layouts, color schemes, spacing, typography, and interaction patterns already in the codebase. New features must visually and structurally align with the current application — consistency is paramount. Do not introduce new design patterns, color palettes, or layout approaches without first checking what already exists.

### Core Principles
1. **Minimalist Design**: Less is more — clean layouts, generous whitespace, only essential elements on screen. Remove clutter, reduce visual noise, and let content breathe.
2. **User-Friendly**: Intuitive navigation, clear CTAs, minimal cognitive load. Every interaction should feel effortless and obvious.
3. **Fully Responsive**: Perfect rendering on ALL devices
4. **Modern Aesthetics**: Contemporary, sleek design language with refined typography and subtle depth
5. **Smooth Animations**: Professional, purposeful motion — never flashy or distracting
6. **Accessibility**: WCAG 2.1 AA compliant
7. **Consistency First**: Always match the existing application's look and feel. Before creating any new UI, explore and reference the current implementation.

### Responsive Breakpoints
```css
/* Mobile First Approach */

/* Extra Small Devices (Portrait Phones) */
@media (max-width: 575.98px) {
  /* Optimized for phones 320px-575px */
  .container { padding: 12px; }
  .font-base { font-size: 14px; }
  .btn { padding: 10px 16px; }
}

/* Small Devices (Landscape Phones, Small Tablets) */
@media (min-width: 576px) and (max-width: 767.98px) {
  /* Optimized for 576px-767px */
  .container { padding: 16px; }
  .font-base { font-size: 15px; }
}

/* Medium Devices (Tablets) - PRIMARY TARGET for Shivagri */
@media (min-width: 768px) and (max-width: 991.98px) {
  /* Optimized for tablets 768px-991px */
  .container { padding: 20px; }
  .font-base { font-size: 16px; }
  .grid-layout { grid-template-columns: repeat(2, 1fr); }
}

/* Large Devices (Laptops) */
@media (min-width: 992px) and (max-width: 1199.98px) {
  /* Optimized for laptops 992px-1199px */
  .container { padding: 24px; }
  .grid-layout { grid-template-columns: repeat(3, 1fr); }
}

/* Extra Large Devices (Desktops) */
@media (min-width: 1200px) and (max-width: 1599.98px) {
  /* Optimized for standard desktops */
  .container { padding: 32px; }
  .grid-layout { grid-template-columns: repeat(4, 1fr); }
}

/* Ultra Large Devices (Large Desktops) */
@media (min-width: 1600px) {
  /* Optimized for 1600px+ screens */
  .container { max-width: 1600px; margin: 0 auto; }
  .grid-layout { grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); }
}
```

### Tablet-First Considerations
Since Shivagri is used for field work, **tablet optimization is CRITICAL**:

```css
/* Tablet-specific optimizations */
@media (min-width: 768px) and (max-width: 1024px) {
  /* Larger touch targets for field use */
  .btn, .input, .select {
    min-height: 48px;
    min-width: 48px;
  }
  
  /* Adequate spacing for gloved/dirty hands */
  .interactive-element {
    margin: 12px;
  }
  
  /* High contrast for outdoor visibility */
  .card {
    border: 2px solid #e0e0e0;
    box-shadow: 0 4px 6px rgba(0, 0, 0, 0.15);
  }
  
  /* Landscape orientation support */
  @media (orientation: landscape) {
    .form-layout {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 20px;
    }
  }
}
```

### Modern UI Component Standards

> Use these samples for structure, sizing and states, not for colour. New UI uses farm green (`#15803d`, hover `#166534`); never use the `#667eea` / `#764ba2` purple shown below. Fonts are Lora for headings and Raleway for the rest (see "Colour" and "Type" in `AGENTS.md`).
> In new code, name the properties in `transition` instead of using `all`.

#### Buttons
```css
.btn-primary {
  /* Modern gradient with depth */
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  border: none;
  border-radius: 8px;
  padding: 12px 24px;
  font-weight: 600;
  letter-spacing: 0.5px;
  
  /* Smooth transitions */
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  
  /* Subtle shadow */
  box-shadow: 0 4px 6px rgba(50, 50, 93, 0.11), 
              0 1px 3px rgba(0, 0, 0, 0.08);
}

.btn-primary:hover {
  transform: translateY(-2px);
  box-shadow: 0 7px 14px rgba(50, 50, 93, 0.1), 
              0 3px 6px rgba(0, 0, 0, 0.08);
}

.btn-primary:active {
  transform: translateY(0);
}
```

#### Cards
```css
.card {
  background: #ffffff;
  border-radius: 12px;
  padding: 24px;
  
  /* Modern shadow system */
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12), 
              0 1px 2px rgba(0, 0, 0, 0.24);
  
  transition: all 0.3s cubic-bezier(0.25, 0.8, 0.25, 1);
}

.card:hover {
  box-shadow: 0 14px 28px rgba(0, 0, 0, 0.25), 
              0 10px 10px rgba(0, 0, 0, 0.22);
  transform: translateY(-4px);
}
```

#### Inputs
```css
.input-modern {
  border: 2px solid #e0e0e0;
  border-radius: 8px;
  padding: 12px 16px;
  font-size: 16px;
  transition: all 0.3s ease;
  
  /* Prevent zoom on mobile */
  @media (max-width: 767.98px) {
    font-size: 16px; /* Prevents iOS zoom */
  }
}

.input-modern:focus {
  border-color: #667eea;
  outline: none;
  box-shadow: 0 0 0 3px rgba(102, 126, 234, 0.1);
}
```

#### Navigation
```css
.navbar {
  background: #ffffff;
  border-bottom: 1px solid #e0e0e0;
  padding: 16px 24px;
  
  /* Sticky with blur effect */
  position: sticky;
  top: 0;
  backdrop-filter: blur(10px);
  background: rgba(255, 255, 255, 0.95);
  z-index: 1000;
  
  /* Smooth shadow on scroll */
  transition: box-shadow 0.3s ease;
}

.navbar.scrolled {
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
}
```

### Animation Standards

#### Page Transitions
```typescript
// Angular animation example
export const fadeSlideIn = trigger('fadeSlideIn', [
  transition(':enter', [
    style({ opacity: 0, transform: 'translateY(20px)' }),
    animate('300ms cubic-bezier(0.4, 0, 0.2, 1)', 
      style({ opacity: 1, transform: 'translateY(0)' })
    )
  ])
]);
```

#### Loading States
```css
/* Modern skeleton loader */
.skeleton {
  background: linear-gradient(
    90deg,
    #f0f0f0 25%,
    #e0e0e0 50%,
    #f0f0f0 75%
  );
  background-size: 200% 100%;
  animation: skeleton-loading 1.5s ease-in-out infinite;
}

@keyframes skeleton-loading {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}
```

#### Micro-interactions
```css
/* Button ripple effect */
.btn-ripple {
  position: relative;
  overflow: hidden;
}

.btn-ripple::after {
  content: '';
  position: absolute;
  top: 50%;
  left: 50%;
  width: 0;
  height: 0;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.5);
  transform: translate(-50%, -50%);
  transition: width 0.6s, height 0.6s;
}

.btn-ripple:active::after {
  width: 300px;
  height: 300px;
}
```

### Accessibility Requirements
```css
/* Focus visible for keyboard navigation */
*:focus-visible {
  outline: 2px solid #667eea;
  outline-offset: 2px;
}

/* High contrast mode support */
@media (prefers-contrast: high) {
  .btn-primary {
    border: 2px solid currentColor;
  }
}

/* Reduced motion for accessibility */
@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }
}
```

---

## Development Workflow

### Starting a New Ticket
1. User says: "start working on ticket SHI-XX"
2. Check/switch to correct branch (feature/shiXX)
3. Review ticket requirements in Linear
4. **Read `context.md`** for project-level context
5. **Consult `graphify-out/GRAPH_REPORT.md`** (and `graph.json` as needed) to understand the relevant codebase slice
6. **For any UI/UX work**, pick the lead design skill from `AGENTS.md`, and load `ui-ux-pro-max` at `.agent/skills/ui-ux-pro-max/SKILL.md` for UX guidelines
7. **Study existing UI/UX patterns** — Browse current components, layouts, and styles to understand the established design language
8. Break down into implementation steps (BOTH frontend AND backend)
9. Confirm approach with user
10. Implement with minimalist UX standards, matching existing patterns, and backend architecture
11. Show changes summary
12. Wait for user review and commit

### Code Quality Standards
- **TypeScript**: Strict mode enabled, no `any` types
- **Angular**: Follow official style guide, use OnPush change detection
- **Performance**: Lazy load modules, optimize bundle size
- **Accessibility**: ARIA labels, keyboard navigation, screen reader support

### File Naming Conventions
```
components/
  ├── farm-management/
  │   ├── farm-management.component.ts
  │   ├── farm-management.component.html
  │   └── farm-management.component.scss
  ├── soil-testing/
  └── shared/
      ├── ui/
      └── forms/

Note: Test files (.spec.ts) are not created automatically - developer writes tests manually.
```

---

## Error Handling

### User Feedback
Always provide clear, actionable error messages:

```typescript
// Good
this.toastr.error(
  'Unable to save farm data. Please check your internet connection.',
  'Save Failed'
);

// Bad
this.toastr.error('Error occurred');
```

### Loading States
Show loading indicators for all async operations:

```html
<button [disabled]="isLoading" (click)="saveFarm()">
  <span *ngIf="!isLoading">Save Farm</span>
  <span *ngIf="isLoading">
    <i class="spinner"></i> Saving...
  </span>
</button>
```

---

## IMPORTANT REMINDERS

### What NOT to Do (Token Saving Measures)
1. ❌ **NO Frontend-Only Implementation** - Never implement frontend without backend
2. ❌ **NO Documentation** - Don't create any .md files unless explicitly asked
3. ❌ **NO Test Cases** - Don't write .spec.ts or any test files unless explicitly asked
4. ❌ **NO Testing/Running** - Don't run npm commands, build, or test unless explicitly asked
5. ❌ **NO Commits** - Don't commit or push; leave for developer review
6. ❌ **NO Production Access** - Never log into production servers
7. ❌ **NO Inconsistent UI** - Never introduce new design patterns without studying existing implementation first
8. ❌ **NO Cluttered Interfaces** - Never build busy, bloated, or visually noisy screens

### What TO Do
1. ✅ **Implement FULL-STACK** - Always create both frontend AND backend components
2. ✅ **Apply backend architecture** - Routes, controllers, services, models with indexes
3. ✅ **Add RBAC & security** - JWT validation and permission checks
4. ✅ **Optimize for performance** - Database indexes, efficient queries, <200ms response
5. ✅ **Apply UX standards** - Modern, minimalist, user-friendly design aligned with existing implementation
6. ✅ **Reference existing patterns** - Always study current codebase UI/UX before building new features
7. ✅ **Show brief summary** - List both frontend and backend files modified
8. ✅ **Wait for review** - Let developer test, commit, and push

---

## Communication Standards

### When Starting Work
```
Starting work on ticket [TICKET_NUMBER]: [Ticket Title]

Current branch: [branch_name]
Switched to: feature/[ticket_number]

Implementation plan:
Frontend:
- [Frontend step 1]
- [Frontend step 2]

Backend:
- [API endpoint]
- [Database model]
- [Business logic]
- [RBAC/permissions]

Proceeding with full-stack implementation...
```

### When Changes Complete
```
✅ Implementation complete for [TICKET_NUMBER]

Frontend files modified:
- [component.ts]
- [component.html]
- [component.scss]
- [service.ts]

Backend files modified:
- [routes.js]
- [controller.js]
- [service.js]
- [model.js]

Key changes:
Frontend:
- [Frontend change 1]
- [Frontend change 2]

Backend:
- [API endpoint created]
- [Database schema added]
- [RBAC implemented]

Ready for your review and testing.

When ready to commit:
git add .
git commit -m "[Your commit message]"
git push
```

### When Blocked or Need Input
```
⚠️ Need input on [TICKET_NUMBER]

Current progress:
- ✅ [Completed item]
- ⏳ [In progress]
- ❓ [Blocker/Question]

Question: [Clear, specific question]

Options:
1. [Option 1]
2. [Option 2]

What would you prefer?
```

---

## Special Considerations for Shivagri

### Field Work Optimization
- **Touch targets**: Minimum 48x48px for tablet use
- **Contrast**: High contrast for outdoor visibility
- **Loading**: Show clear progress for slow connections
- **Offline**: Consider offline-first approach for field areas
- **Forms**: Auto-save drafts, minimal required fields

### Multilingual Support
- Gujarati font support (Noto Sans Gujarati)
- RTL layout consideration if needed
- Clear font rendering in PDF reports

### Agricultural Context
- Use familiar terminology for farmers
- Include helpful tooltips and guidance
- Visual indicators (icons, colors) for soil health, fertilizer levels
- Clear data visualization for test results

---

## FINAL CHECKLIST

Before marking any ticket complete:

**Frontend:**
- [ ] Component/UI implementation complete
- [ ] Service for API calls created
- [ ] UX is modern, minimalist, user-friendly, responsive, and accessible
- [ ] New UI aligns with existing application patterns and structure
- [ ] Models/interfaces defined

**Backend:**
- [ ] API endpoints created with routes
- [ ] Controllers implemented
- [ ] Business logic in services
- [ ] Database models/schemas with indexes
- [ ] JWT authentication added (if needed)
- [ ] RBAC permissions implemented
- [ ] Input validation and error handling
- [ ] Performance optimizations (indexes, pagination)

**General:**
- [ ] NO documentation files created (.md, README, etc.)
- [ ] NO test cases written (.spec.ts, .test.ts, etc.)
- [ ] NO testing or running performed (npm commands, builds, etc.)
- [ ] NO production server access attempted
- [ ] NO automatic commits/pushes made
- [ ] Brief changes summary provided to user
- [ ] Waiting for user review and approval

---

## Remember

**This skill ensures Shivagri maintains professional development standards while delivering an exceptional user experience. Every line of code should reflect our commitment to quality, safety, and user satisfaction.**

**CRITICAL - ELEVEN ABSOLUTE RULES:**
1. ✅ ALWAYS read `context.md` and consult `graphify-out/` (GRAPH_REPORT.md, graph.json) before starting any task
2. ✅ ALWAYS use the `.agent/skills/ui-ux-pro-max` skill for any UI/UX work
3. ✅ ALWAYS implement BOTH frontend AND backend (full-stack)
4. ✅ ALWAYS reference existing UI/UX patterns before building anything new — consistency is mandatory
5. ✅ ALWAYS deliver modern, minimalist, user-friendly interfaces — clean, uncluttered, purposeful
6. ❌ NO production server access (EVER)
7. ❌ NO automatic commits or pushes
8. ❌ NO documentation creation (unless explicitly requested)
9. ❌ NO test case writing (unless explicitly requested)
10. ❌ NO testing or running (unless explicitly requested)
11. ✅ ALWAYS provide brief summaries and wait for developer review

**FULL-STACK IMPLEMENTATION IS MANDATORY.**
**UX MUST BE MODERN, MINIMALIST, AND USER-FRIENDLY — NO COMPROMISE.**
**ALWAYS ALIGN WITH EXISTING IMPLEMENTATION — STUDY BEFORE YOU BUILD.**
**NO EXCEPTIONS on production access. NO WASTED TOKENS on docs/tests.**
**BACKEND ARCHITECTURE MUST BE OPTIMIZED FOR QUICK RESPONSES (<200ms).**
