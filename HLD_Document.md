# High-Level Design and Architecture
**Project:** Hospital Management Scheduling & Inventory System  

---

## 1. Architectural Analysis

Based on the provided Software Requirements Specification (SRS), the following factors drive the system's architecture:

**Key Functional Requirements:**
- **Authentication:** 2FA and Role-Based Access Control (RBAC).
- **Staff Roster & Self-Service:** Roster creation, publishing, shift swapping, and leave requests.
- **Inventory Tracking:** Real-time lookup for medical equipment via Barcode/RFID.
- **Notifications & Reporting:** Asynchronous SMS dispatch for urgent shifts and automated PDF/XLSX reports.

**Non-Functional Requirements:**
- **Performance:** Sub 1.5-second latency for inventory lookup.
- **Availability:** 99.9% uptime and **zero downtime** during 06:00–09:00 shift changes.
- **Security:** Strict HIPAA adherence (AES-256 natively encrypted DB, TLS 1.3 endpoints, immutable audit logs, masked PII).
- **Usability & Reliability:** "Offline Mode" required for mobile synchronization, and standard high-glare "fat-finger" IPad Gen 8 screens logic. 

**Constraints & Architectural Drivers:**
- **Driver 1 (Budget & Timeline):** With only 10 weeks and a $45,000 budget for the initial MVP, over-engineering via vast Microservices topologies is strongly discouraged. Rapid Application Development requires high cohesion.
- **Driver 2 (Reliable Mobile Operations):** High-glare UI limitations and "offline sync" requirements immediately push the presentation layer toward Progressive Web App (PWA) methodology, skipping cost-heavy native stores.
- **Driver 3 (Read-Heavy Performance Needs):** Medical equipment search operations necessitate an isolated fast-access pattern (Caching).

---

## 2. Architectural Style Selection

**Selected System Architecture: Layered Modular Monolith with an Offline-First Presentation Layer**

**Client Application:**
*Offline-First Progressive Web Application (PWA):*
To maintain optimal cost efficiency within the $45k budget while delivering native-like features for Apple iPad Gen 8 and Windows 11 hardware, a single React/Vue codebase deployed as a PWA is justified. The browser’s Service Workers and IndexedDB fulfill the offline mode / sync reliability constraint directly allowing "Wait until Connectivity Restored".

**Backend Server Style:**
*Modular Monolith with Background Workers (Event-Driven Task Queue):*
A monolithic deployment containing strictly bounded contexts (Identity, Scheduling, Inventory). A strictly service-oriented or full Microservices layout incurs large deployment and infrastructure costs (Kubernetes, distributed tracing) directly conflicting with our MVP budget/timeline. However, heavy sub-tasks (PDF generation and SMS notifications) are isolated behind a task queue to prevent HTTP request saturation. 

**Deployment Assumption:**
Containerized app instances via PaaS (e.g., Azure or AWS) natively running a 'Blue/Green' deployment sequence routing to achieve the "zero downtime during shift changes" operational constraint.

---

## 3. High-Level System Decomposition

**Major Subsystems/Modules:**

1. **Identity & Access Management (IAM):**
   *Responsibilities:* RBAC enforcement, generating JSON Web Tokens (JWT), 2FA validation, and masking sensitive phone number identifiers from restricted profiles.
2. **Scheduling & Roster Module (Core MVP):**
   *Responsibilities:* Processes Department Head workflows for shift creation, auto-checks regulatory conflict laws, handles peer self-service shift swaps, coordinates and updates states.
3. **Inventory Tracking Module:**
   *Responsibilities:* Consumes API inputs from the external Barcode/RFID scanners, updates database states, relies heavily on a sub-1.5s caching layer (e.g., Redis).
4. **Asynchronous Background Workers:**
   *Responsibilities:* Processes heavy operations—PDF/XLSX Reporting tasks and integrating physical SMS APIs—guaranteeing rapid UI responses.
5. **Audit Logging Service:**
   *Responsibilities:* Consumes events from the Roster core system acting as a completely append-only table to satisfy the strict HIPAA compliance and Legal Labor disputes rule.

---

## 4. UML Design Artifacts

### a) System Context Diagram
*This displays the system boundaries mapping human actors physically outside of the internal data structure.*

![Context Diagram](./context.png)

### b) High-Level Component Diagram
*Logical view showing independent boundaries and technological agnostic paths (Databases vs Caching Layer vs Application endpoints).*

![Component Diagram](./component.png)

### c) Key Use-Case Realization: Shift Roster Modification
*A chronological timeline illustrating a successful modification via the API Gateway invoking Background SMS workers alongside strict Audit capabilities.*

![Sequence Diagram](./sequence.png)

---

## 5. Design Rationale

**Why this Architecture was Chosen:**
A Modular Monolith represents the highest return on investment. Cost is drastically minimized against pure distributed networks because DevOps pipelines are simplified. Meanwhile, internal component isolation ensures teams operate safely avoiding spaghetti code when extending out the Inventory or Audits later on. 

**How Non-Functional Requirements are Addressed:**
- **Zero Downtime Constraint:** A stateless Modular Monolith deployed Blue-Green allows overlapping sessions without 06:00 AM server restart interruptions.
- **Offline Reliability:** Service workers in the PWA intercept failed UI network attempts and hold payloads locally until standard Wi-Fi is restored natively.
- **Security & Privacy Masking:** Centralized API Gateways intercept all packets directly routing toward the generic IAM logic before handling context (protecting AES-256 databases entirely behind a VPC).

**Trade-offs, Alternatives & Assumptions:**
- *Alternative:* Distributed Microservices. *Trade-off:* We lose independent elastic scaling per feature by utilizing a monolith; however, the MVP footprint of general hospital usage makes massive scalable compute irrelevant right now.
- *Alternative:* Native App deployment. *Trade-off:* Building separate SWIFT/Windows SDK codebases extends past 10 weeks and fractures offline behavior implementations. PWA consolidates it.
- *Assumptions:* The inherited SQL Database schemas are structured linearly enough to import, and standard Network IT hardware provides basic TCP/IP load-balancers out of the box.

---

## 6. Traceability Table

| **Component/Subsystem Level Element** | **Traced SRS Requirement** | **Verification Mechanism** |
| :----------------------------------- | :------------------------- | :------------------------- |
| IAM & Auth Module | FR: Authentication (2FA) | Requires Employee ID payload upon POST. |
| IAM Boundary Masking Logic | Domain: Privacy Masking | Filters Phone # JSON properties if Non-Admin. |
| Service Workers & IndexedDB (PWA) | NFR: Offline Mode | SyncQueue logic re-transmits POST drops. |
| In-Memory Caching Node (Redis) | NFR: Perf < 1.5s Lookup | Database bypass for Barcode Indexing map. |
| Append-Only Audit Service API | Domain: Audit Trail | Write-only structure to SQL tables. |
| Background Task Queue Dispatcher | FR: Automated SMS Alerts | Webhook integrations toward external SMS API. |
| Scheduling Component Controller | FR: Staff Roster Management | Create, Edit, Workflow Swaps. |

