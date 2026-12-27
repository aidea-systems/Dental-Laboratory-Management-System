# DENTAL LABORATORY MANAGEMENT SYSTEM
## Complete Software Requirements Specification (SRS)

**Project:** Dental Laboratory Management Platform  
**Document type:** Functional & Technical Product Specification  
**Version:** 1.0  
**Status:** Approved scope for functional demo / MVP  
**Language:** English

---

# 1. PROJECT OVERVIEW

## 1.1. Project Vision

The goal is to develop a centralized web-based management platform for a dental laboratory employing approximately six people and collaborating with multiple dental clinics and dentists.

The laboratory currently operates using a largely manual workflow involving email communication, STL file transfers, physical dental prosthesis production, manually written declarations, manually generated invoices, and disconnected financial records.

The owner is experiencing difficulties managing the growing number of jobs, tracking production progress, delegating work, maintaining documentation, monitoring material consumption, and tracking outstanding payments.

The new platform must digitize and centralize these operations.

**The primary objective is not to build a complicated ERP system. It is to build an extremely simple, intuitive and reliable operational platform that people with limited computer skills can use without training or technical knowledge.**

The system should allow the laboratory owner to manage the entire operation from one dashboard, while employees and dentists receive simplified interfaces tailored to their responsibilities.

## 1.2. Core Business Objectives

The platform must achieve the following objectives:

1. Centralize all dental laboratory jobs in one system.
2. Prevent jobs from being forgotten or lost in email conversations.
3. Allow employees to independently take responsibility for available production tasks.
4. Provide customizable production workflows for different types of dental work.
5. Track every production phase, responsible employee, material and LOT number.
6. Allow dentists to submit jobs and monitor their progress.
7. Provide a structured communication channel between the laboratory and dentists.
8. Maintain complete historical records of jobs and production activities.
9. Automate material inventory tracking and consumption.
10. Centralize invoices, payments, dentist balances and financial information.
11. Automatically generate mandatory laboratory documentation using information already recorded in the system.
12. Reduce manual administration and eliminate unnecessary paperwork.

## 1.3. Product Design Philosophy

The application must follow these principles:

- Simplicity over feature density.
- Mobile-first experience for employees.
- Minimalist and professional interface.
- Clear navigation and large, understandable buttons.
- No unnecessary information displayed by default.
- Advanced information accessible through expandable sections, dropdowns and detailed views.
- No complicated technical terminology.
- Every important operation should require as few interactions as reasonably possible.

The application should feel like a simple business tool, not a traditional enterprise ERP.

---

# 2. USER ROLES AND ACCESS CONTROL

The application must support role-based access control (RBAC).

Each user must have an individual account.

The initial laboratory configuration includes:

- One laboratory owner.
- Five laboratory employees.
- Multiple dentists.
- External accountant (Svjetlana).

The architecture should support adding more users without structural changes.

## 2.1. Laboratory Owner – Administrator

The owner has full access to the entire system.

Responsibilities:

- Create and manage jobs.
- Accept dentist inquiries.
- Create production templates.
- Assign and reassign employees.
- Monitor all production activities.
- Manage dentists and clinics.
- Upload and manage STL files and photographs.
- Manage materials, inventory and LOT numbers.
- Manage invoices and payments.
- Generate mandatory declarations.
- Monitor financial performance.
- Manage employee salaries.
- Access archived jobs.
- Manage user accounts and permissions.
- Configure system settings.

The owner is the only user with access to financial information, except for the specifically restricted accountant invoice portal.

## 2.2. Laboratory Employees

Employees primarily use smartphones.

Employees must be able to:

- View all active jobs.
- See which jobs are assigned to them.
- See jobs available for taking over.
- Take responsibility for available production phases.
- Take over an already assigned job when necessary.
- Complete production phases.
- Add mandatory production notes.
- Record materials and LOT numbers.
- Enter material consumption quantities.
- Create new material or LOT entries when necessary.
- Hand over completed phases to the general employee queue or directly to another employee.
- Receive in-app notifications.
- Review their own production activity.

Employees MUST NOT have access to:

- Job selling prices.
- Invoices.
- Financial dashboards.
- Dentist outstanding balances.
- Profitability reports.
- Salary information.
- STL files.
- Patient photographs.
- Other confidential digital case documentation.

Employees are responsible for physical production, not digital dental design or financial administration.

The interface must not expose restricted data through direct URLs, API requests or other application interfaces.

## 2.3. Dentists – External Users

Dentists have access to their own clinic and job information.

They must be able to:

- Register independently.
- Receive invitations from the laboratory owner.
- Submit new job inquiries.
- Upload STL files.
- Upload photographs.
- Enter patient information when available.
- Describe the requested dental work.
- Add comments and instructions.
- Track job progress.
- Communicate with the laboratory owner.
- Request corrections.
- Approve prototypes.
- Review their own job history.
- Access their own available documents and invoices, subject to the configured permissions.

Dentists must never see:

- Other clinics' jobs.
- Other dentists' financial information.
- Internal laboratory discussions.
- Employee-related information.
- Internal production costs.

Multiple dentists may belong to the same dental clinic.

## 2.4. External Accountant – Svjetlana

Svjetlana is an external accountant and must receive a separate account.

Her access must be limited to accounting documentation.

She must be able to:

- View an overview of issued invoices.
- Filter invoices by date, invoice number and dentist/clinic.
- Open and download invoice PDFs.
- Access the invoice archive.

She must NOT have access to:

- STL files.
- Patient photographs.
- Production workflows.
- Internal employee discussions.
- Inventory.
- Production costs.
- Internal profitability reports.

The exact accounting permissions and required exports will be finalized with the laboratory and accountant.

---

# 3. APPLICATION STRUCTURE AND NAVIGATION

The application should have different navigation structures depending on the user's role.

## 3.1. Owner Navigation

Recommended main navigation:

1. Dashboard
2. Jobs
3. Dentists & Clinics
4. Inventory
5. Documents
6. More

The More section contains additional functionality:

- Employees
- Financial Management
- Invoices
- Salaries
- Reports
- Settings
- User Management

Financial information must not be prominently displayed on the main dashboard.

It should be accessible through an additional dropdown or expandable financial section.

The owner frequently uses a monitor located in a shared office. Employees must not be able to see confidential financial information displayed on the screen.

## 3.2. Employee Navigation

The employee interface must be significantly simpler.

Recommended navigation:

1. My Jobs
2. Available Jobs
3. Notifications
4. Profile

The initial employee screen must prioritize jobs currently assigned to the employee.

Available jobs should appear in a separate expandable section or tab.

## 3.3. Dentist Navigation

Recommended navigation:

1. My Jobs
2. New Job
3. Messages
4. Documents
5. Clinic Profile

## 3.4. Accountant Navigation

Recommended navigation:

1. Invoice Overview
2. Invoice Archive
3. Downloads
4. Profile

---

# 4. JOB MANAGEMENT MODULE

This is the central module of the entire application.

Every dental laboratory job must have an individual digital job card.

The job card is the primary source of information throughout the production process.

## 4.1. Job Creation

Jobs can be created in two different ways.

### Method A – Dentist Creates a Job Inquiry

A dentist logs into the portal and creates a new job.

The dentist enters:

- Dental clinic.
- Dentist.
- Patient name (optional).
- Patient reference/code (optional).
- Free-text patient/case description.
- Type of dental work.
- Job description.
- Instructions.
- Requested completion date.
- STL files.
- Photographs.
- Additional attachments.

The job initially receives the status:

**UPIT (INQUIRY)**

The inquiry is visible to the laboratory owner.

It is not yet considered an accepted production job.

The owner can:

- Open the inquiry.
- Review the submitted information.
- Download submitted files.
- Communicate with the dentist.
- Accept the inquiry.
- Reject the inquiry.
- Request additional information.

When the owner accepts the inquiry, the job becomes:

**ZAPOČETO (STARTED)**

At acceptance, the owner selects the appropriate production template.

### Method B – Owner Creates a Job Directly

Sometimes the dentist sends the required information and files through email, phone or another communication channel.

In this case, the owner creates the job directly.

The owner enters the relevant information, uploads the files and selects the production template.

The job immediately receives:

**ZAPOČETO (STARTED)**

This allows the laboratory to register jobs that were not submitted through the dentist portal.

## 4.2. Job Identification

Every job must receive an automatically generated unique identification number.

Example:

- JOB-0001
- JOB-0002
- JOB-0003

The numbering must be sequential and unique.

## 4.3. Job Card Structure

Each job card must contain the following information.

### General Information

- Unique job ID.
- Dental clinic.
- Dentist.
- Patient name (optional).
- Patient reference (optional).
- Free-text patient/case description.
- Type of dental work.
- Job description.
- Date received.
- Requested completion date.
- Priority.
- Current business status.
- Current production phase.
- Responsible employee.
- Selected production template.

### Files and Attachments

- Multiple STL files.
- Multiple photographs.
- PDF documents.
- Other attachments.

Files must support drag-and-drop upload.

### Production Information

- Production stages.
- Stage status.
- Assigned employee.
- Stage start timestamp.
- Stage completion timestamp.
- Production notes.
- Materials used.
- LOT numbers.
- Material quantities consumed.
- Handover history.

### Communication

Two completely separate communication channels must exist:

1. External communication between the owner and dentist.
2. Internal communication between the owner and employees.

These channels must be separated at the database and permission level.

### Documents

- Generated declarations.
- Invoices.
- Other job-related documents.

### Financial Information

Owner-only section:

- Agreed selling price.
- Invoice information.
- Payment status.
- Payment history.
- Material costs.
- External service costs.
- Internal profitability information.

### Activity History

A chronological history of all relevant activities.

Examples:

- Job created.
- Inquiry accepted.
- Production template selected.
- Employee assigned.
- Phase started.
- Phase completed.
- Material consumed.
- LOT recorded.
- Correction requested.
- Prototype approved.
- Job completed.
- Job delivered.
- Payment received.
- Invoice generated.

Every activity must include the responsible user and timestamp.

---

# 5. JOB STATUS MANAGEMENT

Business statuses and production phases must be treated as separate concepts.

This is essential because production workflows are customizable.

## 5.1. Main Job Statuses

Initial statuses:

| Status | Description |
|---|---|
| UPIT | Dentist submitted a new inquiry |
| ZAPOČETO | Owner accepted or directly created the job |
| KOREKCIJA | Dentist requested a correction |
| GOTOVO | Production work completed |

Additional delivery information must be tracked separately.

## 5.2. Status Transitions

Typical lifecycle:

UPIT → ZAPOČETO → Production Phases → GOTOVO → Delivery → Archived

A correction can interrupt the production process:

Production Phase → KOREKCIJA → Relevant Production Phase

The system must preserve the complete history of previous statuses.

---

# 6. CUSTOM PRODUCTION WORKFLOW BUILDER

One of the most important requirements is the ability to create custom production workflows.

Different types of dental work require different production procedures.

For example:

- A two-tooth restoration.
- A single crown.
- A dental bridge.
- All-on-4.
- All-on-6.
- Other custom dental prosthetic work.

The laboratory owner must be able to create and manage reusable production templates.

## 6.1. Production Template Management

The owner can:

- Create a new template.
- Name the template.
- Add production stages.
- Remove stages.
- Rename stages.
- Reorder stages.
- Edit existing templates.
- Duplicate templates.
- Save templates for future jobs.

Example:

**Template: All-on-4**

1. Case preparation.
2. Digital planning.
3. Design.
4. Prototype production.
5. Prototype approval.
6. Final production.
7. Finishing.
8. Quality control.
9. Ready for delivery.

**Template: Single Crown**

1. Case preparation.
2. Design.
3. Production.
4. Finishing.
5. Quality control.
6. Ready for delivery.

These are illustrative examples. The owner defines the actual production processes.

## 6.2. Production Stage Configuration

Each production stage must contain:

- Stage name.
- Stage description (optional).
- Sequence number.
- Current status.
- Assigned employee.
- Start timestamp.
- Completion timestamp.
- Production notes.
- Material consumption records.
- LOT numbers.
- Handover information.

## 6.3. Template Flexibility

The owner must be able to select a template when creating a job.

The generated stages should be editable for that specific job without changing the original template.

Changes to a template must not automatically modify existing jobs.

---

# 7. EMPLOYEE JOB MANAGEMENT

## 7.1. Shared Production Queue

All employees can see all active production jobs.

However, the employee interface must prioritize:

1. My Jobs.
2. Available Jobs.

### My Jobs

Displays jobs currently assigned to the logged-in employee.

### Available Jobs

Displays active jobs with production stages that are waiting for an employee to take responsibility.

Employees cannot see jobs that have been archived.

## 7.2. Taking Responsibility for a Job

An employee opens an available job and clicks:

**TAKE JOB**

The system must:

- Assign the current production stage to that employee.
- Record the employee ID.
- Record the start timestamp.
- Change the stage status to In Progress.
- Move the job into the employee's My Jobs section.

Other employees must see that the job is no longer available for that stage.

The assignment operation must be atomic to prevent two employees from taking the same stage simultaneously.

## 7.3. Completing a Production Stage

When an employee finishes their work, they click:

**COMPLETE STAGE**

Before completion, the employee must:

1. Enter a production note describing the work performed.
2. Record the materials used, where applicable.
3. Select the corresponding LOT number.
4. Enter the consumed quantity.
5. Confirm the stage completion.

The system records:

- Employee.
- Completion timestamp.
- Production note.
- Material records.
- LOT records.
- Quantity consumed.

The employee does not need to enter working hours.

There must be no START/STOP timer or employee time-tracking mechanism.

## 7.4. Handover Options

After completing a stage, the employee has two options.

**Option A – Return to Available Jobs**

The next production stage becomes available to all eligible employees.

**Option B – Assign Directly to Another Employee**

The employee selects a specific colleague.

The selected colleague receives an in-app notification.

The next stage is assigned to that employee.

## 7.5. Taking Over an Already Assigned Job

An employee can take over a job currently assigned to another employee.

The system must:

- Record the previous employee.
- Record the new employee.
- Record the timestamp.
- Record the reason for reassignment.

The owner can also reassign any job at any time.

The complete reassignment history must remain available.

## 7.6. Jobs Not Completed During the Day

If an employee does not finish a job during their working day:

- The job remains assigned to them.
- It remains in My Jobs.
- The employee continues working on it the next day.
- It is not automatically returned to Available Jobs.

The owner can manually reassign it if necessary.

## 7.7. Employee Interface Restrictions

Employees must not have access to STL files or patient photographs.

They are responsible for the physical production stages.

They can see only the job information necessary to perform their assigned work.

---

# 8. DENTIST PORTAL

The dentist portal is an external interface for collaborating dental clinics.

## 8.1. Registration

Two registration methods must be supported.

### Owner Invitation

The owner sends an invitation to a dentist's email address.

The dentist registers using the invitation.

### Self-Registration

The dentist creates an account independently.

The new account receives:

**PENDING APPROVAL**

The owner must approve or reject the account.

Unapproved accounts cannot submit production jobs or access laboratory information.

## 8.2. Clinic Management

The owner can create and manage clinic profiles.

A clinic profile should include:

- Clinic name.
- Address.
- Contact information.
- Associated dentists.
- Individual price list.
- Job history.
- Outstanding balances.
- Payment history.

Multiple dentists can belong to one clinic.

## 8.3. Dentist Job Submission

Dentists can submit new inquiries through the portal.

They must be able to upload STL files, photographs and supporting documents.

They can enter all relevant case information and communicate additional requirements.

The submitted job initially receives UPIT status.

## 8.4. Job Tracking

Dentists can see:

- Their own jobs.
- Current job status.
- Current production phase.
- Job submission date.
- Expected completion date.
- Correction requests.
- Prototype approval requests.
- Delivery status.
- Available documents.

Dentists cannot access internal employee notes or other clinics' information.

---

# 9. PROTOTYPE APPROVAL AND CORRECTIONS

The platform must support a formal prototype approval workflow.

## 9.1. Prototype Ready

When the relevant production phase is completed, the owner can mark the prototype as ready for review.

The dentist receives an in-app notification.

## 9.2. Dentist Approval

The dentist can click:

**APPROVE PROTOTYPE**

The system records:

- Dentist who approved.
- Date and time.
- Job ID.
- Approval history.

The job can continue to the next production phase.

## 9.3. Correction Request

The dentist can click:

**REQUEST CORRECTION**

The dentist must provide:

- Description of the requested correction.
- Optional photographs.
- Optional supporting files.

The job receives KOREKCIJA status.

The owner receives an in-app notification.

The owner can return the job to the appropriate production phase.

All previous approval and correction records must remain available.

---

# 10. COMMUNICATION MODULE

Every job must have two independent communication channels.

## 10.1. External Communication

Visible to:

- Laboratory owner.
- Relevant dentist users.

Features:

- Text messages.
- Comments.
- Attachments.
- Photographs.
- Correction requests.
- Prototype approvals.
- Communication history.

## 10.2. Internal Communication

Visible to:

- Laboratory owner.
- Laboratory employees.

Features:

- Internal comments.
- Production instructions.
- Technical notes.
- Internal issues.
- Handover discussions.
- Supporting internal attachments.

Dentists must never access internal discussions.

---

# 11. FILE MANAGEMENT

## 11.1. STL File Management

The system must support:

- Uploading STL files.
- Downloading STL files.
- Multiple STL files per job.
- Drag-and-drop upload.
- File versioning.
- Version descriptions.
- Upload timestamps.
- Uploading user identification.
- Final version marking.

Example:

- model_v1.stl
- model_v2.stl
- model_v3_final.stl

Previous versions must remain available.

The system does not need an integrated 3D STL viewer in the initial version.

## 11.2. Photograph Management

The owner and dentist can upload multiple photographs to a job.

Photographs must be associated with the relevant job.

The employee role must not have access to these photographs.

## 11.3. General Attachments

Support common formats:

- STL.
- JPG.
- PNG.
- PDF.
- Other necessary document formats.

The system must provide secure file storage and access control.

---

# 12. MATERIALS AND LOT MANAGEMENT

The laboratory must have centralized material and LOT tracking.

This module is essential for production traceability and future cost calculations.

## 12.1. Material Catalog

The owner can create and manage a material catalog.

Each material should include:

- Material name.
- Category.
- Manufacturer.
- Unit of measurement.
- Description.
- Optional minimum stock level.

Examples:

- Zirconia blocks.
- Dental ceramics.
- 3D printing resin.
- Acrylic materials.
- Other laboratory materials.

## 12.2. LOT Management

Each material can have multiple LOT numbers.

Each LOT record should include:

- Material.
- LOT number.
- Supplier.
- Manufacturer.
- Quantity received.
- Remaining quantity.
- Unit cost.
- Purchase date.
- Expiration date, where applicable.

## 12.3. Employee Material Consumption

When completing a production stage, an employee can:

1. Select an existing material.
2. Select its LOT number.
3. Enter the consumed quantity.

The system automatically deducts the consumed quantity from the corresponding LOT inventory.

Every consumption record must be linked to:

- Job ID.
- Production stage.
- Employee.
- Material.
- LOT number.
- Quantity.
- Timestamp.

Employees can also create new material or LOT entries if the required item is missing from the catalog.

New entries should be identifiable for subsequent owner review.

## 12.4. Inventory Management

The owner can view:

- All materials.
- All LOT numbers.
- Current stock levels.
- Consumed quantities.
- Historical consumption.
- Consumption per job.
- Consumption per production stage.
- Minimum stock alerts.

The system must prevent accidental negative stock.

Only the owner can authorize an exception or stock adjustment.

## 12.5. Material Purchasing

The owner can register new material purchases.

Required information:

- Supplier.
- Material.
- LOT number.
- Quantity.
- Purchase price.
- Purchase date.
- Optional invoice or delivery document attachment.

Confirming the receipt automatically increases the relevant inventory quantity.

## 12.6. Future AI Integration

In a later development phase, the system should support AI-based document reading.

The owner uploads a supplier invoice or delivery note.

AI extracts:

- Material name.
- Manufacturer.
- LOT number.
- Quantity.
- Purchase price.
- Supplier.

The owner reviews and confirms the extracted information before the inventory is updated.

This feature is not required in the functional demo.

---

# 13. DELIVERY MANAGEMENT

The laboratory supports several delivery methods:

1. Dentist collects the finished work.
2. Laboratory owner personally delivers the work.
3. Courier service delivers the work.

The system must support these delivery methods.

## 13.1. Delivery Statuses

Suggested delivery statuses:

- Waiting for production completion.
- Completed in laboratory.
- Ready for collection.
- Out for delivery.
- Delivered.

The owner can manually change the delivery status.

## 13.2. Delivery Confirmation

When the work is physically handed over, the owner clicks:

**MARK AS DELIVERED**

The system automatically records:

- Delivery date.
- Delivery time.
- User who confirmed delivery.
- Delivery method.

No digital signature is required.

## 13.3. Archiving

Once production is completed, the job must disappear from employees' active job lists.

After delivery, it can be moved into the completed/archive section.

The owner must retain access to the complete job history.

---

# 14. PRIORITY AND DEADLINE MANAGEMENT

The owner controls job priorities.

## 14.1. Priority Levels

Three priority levels:

- Normal.
- High Priority.
- Urgent.

Only the owner can change priorities.

Employees can see the priority but cannot modify it.

## 14.2. Job Deadlines

Every job can have a requested completion date.

The system must record:

- Date received.
- Expected completion date.
- Actual completion date.
- Delivery date.

## 14.3. Sorting

Jobs should be sortable by:

- Priority.
- Deadline.
- Date received.
- Dentist.
- Clinic.
- Production stage.
- Assigned employee.
- Job status.

Default sorting:

1. Urgent.
2. High Priority.
3. Normal.

Within each priority, jobs are sorted by the nearest deadline.

---

# 15. NOTIFICATION SYSTEM

The initial version must include in-app notifications.

No email or WhatsApp automation is required in the functional demo.

## 15.1. Employee Notifications

Examples:

- New job assigned.
- Job directly handed over by another employee.
- Job reassigned.
- Important production updates.

## 15.2. Owner Notifications

Examples:

- New dentist inquiry.
- Dentist account awaiting approval.
- Dentist requested correction.
- Dentist approved prototype.
- Production phase completed.
- Job approaching deadline.
- Job overdue.
- New material/LOT entry requiring review.

## 15.3. Dentist Notifications

Examples:

- Inquiry accepted.
- Job status changed.
- Prototype ready for approval.
- Correction requested.
- Job completed.
- Job ready for collection.

## 15.4. Deadline Alerts

The owner must receive in-app notifications when:

- A job approaches its deadline.
- A job exceeds its deadline.

A separate overdue jobs module is not required.

The owner can identify overdue jobs through sorting and filtering in the main Jobs module.

---

# 16. OWNER DASHBOARD

The owner dashboard must provide a complete operational overview.

It should display important information immediately without overwhelming the user.

## 16.1. Operational Dashboard

Main information:

- Active jobs.
- New inquiries.
- Jobs completed this month.
- Overdue jobs.
- Jobs approaching deadlines.
- Jobs by production phase.
- Employee workload.
- Recent activity.

The owner should be able to identify problems in the laboratory quickly.

## 16.2. Financial Dashboard

Financial information must be hidden behind a separate expandable section or dropdown.

The main dashboard must not prominently display revenue, profit, salaries or outstanding balances.

Only the owner can access the financial dashboard.

The owner can expand the financial section when needed.

This is important because the dashboard is displayed on a monitor in a shared office.

## 16.3. Dashboard Simplicity

Avoid excessive charts and complex visualizations.

Prioritize:

- Clear numbers.
- Simple status indicators.
- Actionable information.
- Minimal navigation.
- Expandable details.

---

# 17. JOB VIEWS

The Jobs module must support multiple viewing modes.

## 17.1. Business Status Kanban

Columns based on the main business statuses:

- UPIT.
- ZAPOČETO.
- KOREKCIJA.
- GOTOVO.

## 17.2. Production Phase Kanban

A separate Kanban view dynamically displays production stages.

The columns must be generated from the production workflow associated with the jobs.

The system should support different templates and workflows.

## 17.3. Table View

The table should display:

- Job ID.
- Clinic.
- Dentist.
- Work type.
- Current status.
- Current production phase.
- Assigned employee.
- Deadline.
- Priority.

Financial information must only appear for the owner.

## 17.4. Calendar View

The calendar should display jobs based on their expected completion dates.

The owner should be able to review upcoming production deadlines.

---

# 18. FINANCIAL MANAGEMENT MODULE

This module is planned for a later development phase but must be considered in the initial system architecture.

Financial information is exclusively available to the owner.

The accountant receives only the explicitly authorized invoice information.

## 18.1. Job Pricing

Each job has a selling price.

The owner can enter and modify the price.

Employees cannot see the selling price.

## 18.2. Individual Clinic Price Lists

The owner can define different prices for each dental clinic.

Example:

| Work Type | Clinic A | Clinic B |
|---|---:|---:|
| Crown | €100 | €110 |
| Bridge | €280 | €300 |
| All-on-4 | €800 | €850 |

When a new job is created, the system automatically suggests the price based on the clinic's price list.

The owner can manually override the suggested price for an individual job.

## 18.3. Invoice Generation

The owner can generate invoices directly from a job card.

The system should:

- Automatically populate customer information.
- Retrieve job information.
- Generate a unique invoice number.
- Generate a PDF invoice.
- Store the invoice in the job card.
- Store the invoice in the central invoice archive.

The invoice numbering rules, required fields and legal compliance must be confirmed with the accountant and the laboratory.

The system must not assume that generating an ordinary PDF automatically satisfies Croatian fiscalization or e-invoicing requirements.

## 18.4. Payment Management

The owner manually confirms payments.

Issuing an invoice must not automatically mark a job as paid.

Supported payment statuses:

- Unpaid.
- Partially paid.
- Paid.

Supported payment methods:

- Cash.
- Bank transfer.

Every payment record should include:

- Amount.
- Payment date.
- Payment method.
- Related job/invoice.
- User who registered the payment.

Partial payments must be supported.

## 18.5. Cash Payments Without Invoices

Some jobs are paid in cash without the owner issuing a separate invoice through the platform.

The owner must still be able to record the payment and mark the job as paid.

The system must distinguish between payment recording and invoice issuance.

## 18.6. Dentist Financial Profiles

Each clinic profile must have a financial overview.

It should display:

- Total value of jobs.
- Total invoiced amount.
- Total paid.
- Outstanding balance.
- Overdue balances.
- Number of unpaid jobs.
- Payment history.

The owner can open a clinic profile on a smartphone while visiting a dentist.

The owner must be able to show which invoices remain unpaid and record payments immediately.

## 18.7. Combined Payments

A dentist can pay several outstanding jobs in one transaction.

The owner must be able to:

1. Open the dentist profile.
2. Select one or multiple outstanding invoices/jobs.
3. Enter the received amount.
4. Select payment method.
5. Confirm payment.

The system updates the corresponding outstanding balances.

Partial allocation of payments must be supported.

## 18.8. Overdue Payment Alerts

The owner must be able to define or use invoice due dates.

The system should identify overdue invoices and display warnings.

Outstanding balances must be visible from the relevant clinic profile.

## 18.9. Accountant Portal

Svjetlana receives a separate account.

She can access the invoice overview and download invoice PDFs.

She cannot access production, patient files or internal financial profitability.

---

# 19. DECLARATION GENERATION

The laboratory currently prepares mandatory documentation manually.

The owner manually enters information about the dentist, patient, type of dental work and materials used.

This process must be automated.

The exact legal document name, required wording and mandatory fields must be confirmed using the laboratory's existing declaration and applicable regulations.

## 19.1. Automatic Declaration Generation

The system should generate a declaration using information already recorded in the job.

Potential fields:

- Laboratory information.
- Dentist information.
- Patient information, where available.
- Job identification number.
- Type of dental work.
- Description of the manufactured product.
- Materials used.
- Manufacturer information.
- LOT numbers.
- Manufacturing date.
- Declaration number.
- Other legally required information.

## 19.2. Automatic Data Retrieval

LOT numbers must be retrieved directly from the production material consumption records.

The owner must not manually re-enter LOT numbers.

The system must preserve the relationship between:

Job → Production Phase → Material → LOT Number → Declaration.

## 19.3. Declaration Numbering

The system must automatically generate sequential declaration numbers.

The numbering format must be configurable according to the laboratory's existing procedure and applicable requirements.

## 19.4. Declaration Archive

Every generated declaration must:

- Be stored as a PDF.
- Be associated with the corresponding job.
- Be stored in the central document archive.
- Retain its unique number.
- Remain available for later retrieval.

---

# 20. SALARY AND PROFITABILITY MANAGEMENT

The owner does not want employee time tracking.

There must be no employee work timer, stopwatch or START/STOP functionality.

The system only records timestamps for production stage changes.

These timestamps indicate how long a stage has been open, not actual employee working hours.

## 20.1. Monthly Salary Records

The owner can enter monthly salary expenses.

Each salary record should include:

- Employee.
- Month.
- Salary amount.
- Optional note.

Salary information is owner-only.

No employee salary calculations based on individual job working hours are required.

## 20.2. Job Material Costs

Material costs are calculated using the purchase prices and recorded material consumption.

The system should calculate material costs per job.

## 20.3. External Service Costs

The owner can manually record external service costs against an individual job.

## 20.4. Monthly Profitability

The owner should be able to review:

- Revenue.
- Material costs.
- Monthly salary costs.
- External service costs.
- Result after recorded costs.
- Margin percentage.

Basic calculation:

**Operating result (simplified) = Revenue − Material Costs − Salaries − External Service Costs**

**Margin = Operating Result / Revenue × 100**

The system must distinguish invoiced revenue from collected payments.

The financial dashboard should clearly indicate whether it is displaying invoiced amounts or actual cash received.

This is an internal management calculation, not a replacement for statutory accounting.

No additional general overhead module is required.

Do not add rent, electricity, internet, water or other general overhead categories unless explicitly requested later.

---

# 21. SEARCH AND ARCHIVE

All completed jobs must remain accessible to the owner.

The system must not automatically delete historical jobs when they are completed.

## 21.1. Global Search

The owner should be able to search by:

- Job ID.
- Dentist.
- Clinic.
- Patient name.
- Patient reference.
- Job description.
- Type of dental work.
- LOT number.
- Date received.
- Completion date.

## 21.2. Archived Job Details

The owner must be able to open an archived job and review:

- Original job information.
- All production phases.
- Employee assignments.
- Production notes.
- Material consumption.
- LOT numbers.
- STL versions.
- Photographs.
- Internal communication.
- External communication.
- Declarations.
- Invoices.
- Payment history.
- Delivery information.
- Full activity history.

Employees must not automatically gain access to archived jobs.

---

# 22. SECURITY, GDPR AND DATA RETENTION

The platform processes personal data and potentially sensitive health-related information.

Security and privacy must be included in the architecture from the beginning.

## 22.1. Authentication

- Individual user accounts.
- Secure authentication.
- Role-based permissions.
- Password reset functionality.
- Owner two-factor authentication.

## 22.2. Data Access

The backend must enforce permissions.

Hiding UI elements is not sufficient.

Use database-level access control and server-side authorization.

The system must prevent unauthorized users from accessing:

- Other clinics' records.
- Patient photographs.
- STL files.
- Financial information.
- Internal discussions.
- Accounting information.

## 22.3. Audit Log

Important actions must be logged.

Examples:

- Job creation.
- Job modifications.
- Status changes.
- File uploads.
- File version changes.
- Material consumption.
- Inventory adjustments.
- Payment records.
- Invoice generation.
- Declaration generation.
- User permission changes.

Each record must include user and timestamp.

## 22.4. Data Retention

Data must be retained according to applicable legal retention requirements.

Different categories of information may have different retention periods.

The system must support:

- Configurable retention policies.
- Retention metadata.
- Archive management.
- Notifications before relevant retention deadlines.
- Controlled deletion where legally permitted.

Do not hardcode unverified retention periods.

The exact periods must be confirmed with the laboratory and relevant compliance professionals.

---

# 23. BACKUP AND DATA EXPORT

The system must support reliable data recovery.

## 23.1. Automatic Backup

Requirements:

- Daily database backup.
- Backup of uploaded files.
- Separate backup storage.
- Recovery procedures.
- Backup monitoring.
- Backup success/failure logging.

## 23.2. Manual Export

The owner must be able to export information.

Supported formats:

- Excel for structured records.
- PDF for documents.
- ZIP for complete job documentation.

Exports should support:

- Individual jobs.
- Selected jobs.
- Archived jobs.
- Selected date ranges.
- Material and LOT records.
- Dentist and clinic records.
- Financial reports.

Export permissions must follow the same role restrictions as the application.

---

# 24. RESPONSIVE DESIGN AND MOBILE EXPERIENCE

The application must be responsive across desktop, tablet and mobile devices.

The employee interface must be designed mobile-first.

Employees primarily use smartphones.

The owner, dentists and accountant can use both smartphones and computers.

A Progressive Web App (PWA) approach is recommended so users can install the application on their mobile devices without requiring separate native Android and iOS applications.

## 24.1. Employee Mobile UX

Prioritize:

- Large buttons.
- Simple navigation.
- Clear job cards.
- Easy job claiming.
- Simple stage completion.
- Fast material and LOT entry.
- In-app notifications.
- Minimal typing.

## 24.2. Owner Desktop UX

Prioritize:

- Dashboard.
- Job management.
- Kanban views.
- Tables.
- Filters.
- Clinic management.
- Inventory management.
- Financial dropdown.
- Document management.

## 24.3. Dentist UX

Prioritize:

- Easy job submission.
- Easy file uploads.
- Clear status tracking.
- Simple correction requests.
- Prototype approval.
- Easy communication.

---

# 25. FUTURE FEATURES – ROADMAP

The following functionality should be considered in the architecture but is not required to be fully implemented in the initial functional demo.

## Phase 2 – Administrative and Financial Automation

1. Complete invoice generation.
2. Accountant portal.
3. Automatic declaration generation.
4. Advanced payment management.
5. Clinic financial profiles.
6. Salary management.
7. Profitability reports.
8. More advanced inventory reports.

## Phase 3 – Automation and Intelligence

1. AI document reading for supplier invoices.
2. Automatic inventory data extraction.
3. Email notifications.
4. Email templates.
5. Automatic email sending.
6. Advanced business analytics.
7. Additional reporting capabilities.

## Email Integration – Future UI Preparation

The interface can include a future email settings section.

It may contain:

- Email notification settings.
- Message templates.
- Notification preferences.
- Sent email history.

These controls must be clearly marked as coming later.

Do not display non-functional features as if they were already working.

---

# 26. FUNCTIONAL DEMO / MVP SCOPE

The first deliverable must be a working application, not a static mockup or clickable design prototype.

It must use a real database and real authentication.

The demo must support actual interactions between the owner, employees and dentists.

## 26.1. Required Functional Demo Features

### A. Authentication and Roles

- Owner login.
- Employee login.
- Dentist login.
- User registration.
- Dentist approval.
- Role-based permissions.

### B. Job Management

- Owner creates jobs.
- Dentist creates inquiries.
- Unique job numbering.
- Job cards.
- File uploads.
- Status changes.
- Job archive.

### C. Production Management

- Custom production templates.
- Dynamic production phases.
- Employee job claiming.
- Employee reassignment.
- Stage completion.
- Stage notes.
- Direct handover.
- Available jobs queue.
- Production history.

### D. Dentist Portal

- Clinic profiles.
- Dentist profiles.
- New job submissions.
- Job tracking.
- Comments.
- Correction requests.
- Prototype approval.

### E. Material and LOT Management

- Material catalog.
- LOT records.
- Material selection.
- Quantity consumption.
- Automatic inventory deduction.
- Material cost tracking.
- Basic inventory overview.

### F. Communication

- Internal job comments.
- External dentist communication.
- Separate access permissions.
- In-app notifications.

### G. File Management

- STL uploads.
- STL downloads.
- STL versioning.
- Photograph uploads.
- General attachments.

### H. Operational Dashboard

- Active jobs.
- New inquiries.
- Completed jobs.
- Deadlines.
- Employee workload.
- Production phase overview.

### I. Responsive Mobile Interface

- Employee mobile dashboard.
- Owner mobile access.
- Dentist mobile portal.
- PWA installation support.

## 26.2. Functional Demo Acceptance Criteria

The demo is considered functional when the following complete workflow can be successfully demonstrated:

**Scenario 1 – Dentist Submits a Job**

1. Dentist logs in.
2. Dentist creates a new job inquiry.
3. Dentist uploads STL files and photographs.
4. The system assigns a unique job number.
5. The job receives UPIT status.
6. Owner sees the new inquiry.
7. Owner accepts the inquiry.
8. The job becomes ZAPOČETO.
9. Owner selects a production template.

**Scenario 2 – Employee Production Workflow**

1. Employee logs in from a smartphone.
2. Employee sees My Jobs first.
3. Employee opens Available Jobs.
4. Employee selects an available production stage.
5. Employee clicks Take Job.
6. The job appears under My Jobs.
7. Employee records materials and LOT numbers.
8. Employee enters a production note.
9. Employee completes the stage.
10. The next phase becomes available or is assigned directly to another employee.
11. All activities are recorded in the history.

**Scenario 3 – Prototype Approval**

1. Owner marks a prototype as ready.
2. Dentist receives an in-app notification.
3. Dentist opens the job.
4. Dentist approves the prototype.
5. Approval is recorded.
6. Production continues.

**Scenario 4 – Correction**

1. Dentist opens a job.
2. Dentist requests a correction.
3. Dentist enters a comment and optionally uploads a photograph.
4. Job receives KOREKCIJA status.
5. Owner receives a notification.
6. Owner returns the job to the appropriate production phase.

**Scenario 5 – Direct Owner Job Creation**

1. Owner receives job information through email or another channel.
2. Owner creates the job manually.
3. Owner uploads STL files and photographs.
4. Owner selects a template.
5. Job immediately receives ZAPOČETO status.

**Scenario 6 – Job Completion**

1. Employees complete all production phases.
2. The final phase is completed.
3. Job receives GOTOVO status.
4. Job disappears from employee active job lists.
5. Owner can update the delivery status.
6. Owner marks the job as delivered.
7. Job becomes available in the archive.

**Scenario 7 – Material Traceability**

1. Owner creates a material.
2. Owner registers a LOT.
3. Employee uses the material during production.
4. Employee selects the LOT.
5. Employee records the consumed quantity.
6. Inventory is automatically reduced.
7. Owner can see the consumption history linked to the job.

**Scenario 8 – Permissions**

1. Employee logs in.
2. Employee can see active jobs.
3. Employee cannot access STL files or patient photographs.
4. Employee cannot access financial information.
5. Dentist can only access their own clinic's jobs.
6. Accountant can access invoices only.
7. Owner can access the entire application.

---

# 27. RECOMMENDED TECHNICAL ARCHITECTURE

The following technology stack is recommended for development.

The exact implementation may be adjusted by the development team, provided that all functional and security requirements are preserved.

## Frontend

- Next.js.
- React.
- TypeScript.
- Tailwind CSS.
- Responsive component-based UI.

## Backend

- Supabase.
- PostgreSQL.
- Supabase Auth.
- Supabase Storage.
- Server-side functions where required.

## Security

- Row Level Security (RLS).
- Role-based access control.
- Server-side permission validation.
- Secure file storage.
- Audit logging.

## Data Architecture

The database should be structured around the following primary entities:

1. Users.
2. User Roles.
3. Clinics.
4. Dentists.
5. Employees.
6. Jobs.
7. Job Files.
8. File Versions.
9. Production Templates.
10. Production Template Stages.
11. Job Production Stages.
12. Stage Assignments.
13. Stage Notes.
14. Internal Comments.
15. External Comments.
16. Notifications.
17. Materials.
18. Material LOTs.
19. Inventory Transactions.
20. Job Material Consumption.
21. Deliveries.
22. Invoices.
23. Payments.
24. Declarations.
25. Clinic Price Lists.
26. Salary Records.
27. External Service Costs.
28. Audit Logs.

Relationships must preserve complete traceability between jobs, production stages, employees, materials, LOT numbers and generated documents.

## Important Architecture Requirements

- Every job belongs to a clinic and relevant dentist.
- Every job has a unique identifier.
- Every job can use a reusable production template.
- Every job has its own independent production stages.
- Every production stage can have assignment history.
- Every material consumption record references a specific LOT.
- Every payment is linked to the relevant job and/or invoice.
- Every uploaded file is associated with a job and its uploader.
- Every important change is auditable.
- Financial records must be isolated from employee access.
- Internal and external communications must have separate access rules.

The initial deployment can be designed for one laboratory. Do not introduce unnecessary multi-tenant SaaS complexity unless required by the development team.

---

# 28. FINAL PRODUCT REQUIREMENTS

The most important requirement is that the application remains simple.

The laboratory owner and employees are not technical users.

The platform must not overwhelm them with unnecessary information, complex forms or excessive navigation.

The owner should be able to manage jobs, employees, clinics, production, materials and finances without navigating through complicated menus.

Employees should be able to open the application on a smartphone, find their jobs, take responsibility for a phase, record materials and complete their work with minimal effort.

Dentists should be able to submit cases, upload files, monitor progress, communicate and approve prototypes without contacting the owner for every update.

The system must centralize the laboratory's operations while maintaining strict separation between production, patient information and financial data.

**The guiding principle for the entire development is:**

Build a simple application for people who are not technically experienced, while keeping the underlying system structured, traceable, secure and scalable.

The application should make the laboratory's daily work easier, not introduce additional administrative work.

---

# 29. ITEMS TO VALIDATE DURING ON-SITE DISCOVERY

The following details must be confirmed with the laboratory owner and accountant before final production deployment.

They should not block the initial functional demo.

1. Exact existing declaration document and its legally required fields.
2. Declaration numbering format and retention requirements.
3. Existing invoice format and invoice numbering.
4. Croatian fiscalization and e-invoicing requirements.
5. Exact accounting access required by Svjetlana.
6. Whether employee material additions require owner approval.
7. Exact material categories and measurement units.
8. Exact production templates used by the laboratory.
9. Exact employee responsibilities and eligible production stages.
10. Exact patient information required on job cards.
11. Data retention periods for each document category.
12. Invoice due-date rules and payment allocation procedures.
13. Whether the owner wants automatic price suggestions for every job type.
14. Exact monthly salary figures and whether they represent gross or total employer costs.

These decisions should be finalized using actual laboratory documents and workflows rather than assumptions.

---

**END OF SPECIFICATION**

**Document status:** Functional Demo / MVP Scope Defined  
**Primary deliverable:** Working web application with real authentication, database, role permissions, job management and production workflow.