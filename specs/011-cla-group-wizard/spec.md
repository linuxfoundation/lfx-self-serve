# Feature Specification: Create CLA Group wizard in the Project Lens

**Feature Branch**: `feat/issue-6716`
**Created**: 2026-12-28
**Status**: Draft
**Input**: [lfx-self-serve#6716](https://github.com/linuxfoundation/lfx-self-serve/issues/6716), "Create CLA Group wizard in the Project Lens". Part of Story E [lfx-self-serve#6706](https://github.com/linuxfoundation/lfx-self-serve/issues/6706) of the M4 epic [lfx-self-serve#6700](https://github.com/linuxfoundation/lfx-self-serve/issues/6700). Design: the [M4 prototype](https://github.com/linuxfoundation/easyclav2-migration-planning/blob/main/Mockups/M4/EasyCLA_M4_prototype.html) ("Add new CLA Group"). Behaviour reference: the Create CLA Group wizard in the Project Control Center (PCC).

The spec directory name and the git branch are independent.

## Background _(why this exists)_

M4 moves the EasyCLA work of a project team from PCC into the Project Lens. The lens already lists a project's CLA Groups, shows their template, manages repositories and shows signatures and the activity log. It cannot create a CLA Group yet, so a new project still has to be set up in PCC.

This feature adds the wizard that creates a CLA Group. It asks for the same things as PCC's wizard, in the same three steps, and the result is the same CLA Group in EasyCLA. EasyCLA itself does not change.

Two things differ from PCC on purpose, both from the stakeholder review of the prototype:

- Only LF staff can create a CLA Group.
- The template step carries legal guidance, and the contact e-mail is asked for as a shared project address.

Where the prototype and PCC disagree, this spec follows:

| Topic                                                                          | Prototype                           | PCC                                        | This spec follows                                                         |
| ------------------------------------------------------------------------------ | ----------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------- |
| Number of steps                                                                | Three                               | Three                                      | Three. The ticket line lists four topics; name and CLA types share step 1 |
| Layout, labels, helper texts                                                   | As drawn                            | Older wording                              | Prototype                                                                 |
| Rules and messages for name and description                                    | Simplified                          | The real rules                             | PCC                                                                       |
| Contact e-mail label                                                           | "Project CLA contact email"         | "Email Address of Person Managing Project" | Prototype                                                                 |
| When the entity name is missing                                                | Not shown                           | "Correct it in Salesforce" dialog          | Stop, with the prototype's legal guidance                                 |
| Which projects can be picked together                                          | Any number of direct projects       | One project per level, on one branch       | PCC's rule, on the prototype's two levels (FR-024)                        |
| What ticking "Project Group" enrolls                                           | All direct projects                 | Only the project itself                    | PCC                                                                       |
| "Project Group" of a top-level project when a project under it has a CLA Group | Unavailable                         | Available                                  | Prototype                                                                 |
| Where the user lands after Finish                                              | The new CLA Group, Repositories tab | The CLA Group list                         | Prototype                                                                 |

## Clarifications

### Session 2026-12-28

- Q: Which projects can be ticked together in step 3, PCC's rule or the prototype's? → A: **PCC's rule, shown on the prototype's two levels.** The user ticks the project itself, one project under it, or both. Ticking the project itself enrolls only that project. Reason: of the 74 production CLA Groups with enrolled projects, 62 hold one project, 8 hold only the parent project and 4 hold the parent plus some of its projects. None holds sibling projects without their parent, PCC's wizard disables the siblings of a ticked project, and EasyCLA refuses to add a sibling to such a group later unless the parent has a CLA Group of its own. One foundation has a CLA Group of its own next to five CLA Groups of its projects, which the prototype's rule could not produce.
- Q: Two levels or three? → A: **Two**, as in the prototype. No production CLA Group was created for a project two levels below the page it was created from. Such a project gets its CLA Group from its own page.

### Refinements from planning, 2026-12-28 (accepted the same day)

Three independent reviews of the decision above (data, code, product) confirmed it and added these points. They keep the wizard to the CLA Group shapes production already has.

- **A top-level project itself cannot be ticked once a project under it has a CLA Group**, as the prototype draws it. In EasyCLA "Project Group level" is one setting for everything filed under that project. Switching it on later changes how the existing CLA Groups under it behave (which projects can be added to them, and at which level CLA Manager roles are handled). Seven production foundations have several CLA Groups and none at Project Group level. Below the top the project is filed under its parent, so ticking it changes nothing for the projects under it: it stays free, the same as on its parent's page (narrowed in review, 2026-12-29).
- **The project itself and a project under it can be ticked together only at the top**, that is on a project that sits directly under The Linux Foundation or has no parent. Elsewhere the pair would be filed under a third project, a shape production does not have.
- **The CLA Group is filed under the parent of the topmost ticked project**, or under that project itself at the top. This is what PCC sends in every case production has used, and it gives the same result whether a project's CLA Group is created from its own page or from its parent's page.
- **The "Foundation Level CLA group" confirmation is shown only when the CLA Group really is at that level.**

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Create a CLA Group for a project (Priority: P1)

An LF staff member opens "Add new CLA Group" on an Active project, names the CLA Group, chooses the CLA types, picks a template, enters the project's CLA contact e-mail, reviews the generated documents and finishes. The CLA Group exists in EasyCLA and the user lands on it, ready to connect repositories.

**Why this priority**: Without it a new project cannot be set up in the lens, and M4 cannot replace PCC.

**Independent Test**: On a project with no projects under it and no CLA Group, complete the wizard once. The CLA Group appears in the lens and in PCC with the same values, and the activity log shows its creation.

**Acceptance Scenarios**:

1. **Given** an LF staff member who may create CLA Groups on an Active project that has no projects under it, **When** they enter a valid name, tick both CLA types, pick a template, enter a contact e-mail, see both previews and press Finish, **Then** the CLA Group is created with those values and covers that project, the message "CLA group created successfully" is shown, and the user lands on the new CLA Group's Repositories tab.
2. **Given** a CLA Group was just created, **When** the user opens the project's CLA Groups list, **Then** the new CLA Group is listed with its CLA types, without waiting or reloading.
3. **Given** a CLA Group was just created, **When** the user opens the Activity Log, **Then** it shows the creation with the user's name.
4. **Given** a CLA Group created in the lens, **When** the same project is opened in PCC, **Then** PCC shows the CLA Group with the same name, description, CLA types, template and projects.
5. **Given** only "Individual CLA" is ticked, **When** the user reaches the template step and finishes, **Then** only the ICLA document is previewed and created, and the CLA Group shows Individual CLA only. The same holds for "Corporate CLA" alone.

---

### User Story 2 - Only LF staff can use the wizard (Priority: P1)

Creating a CLA Group is a project setup and legal step. The wizard works only for LF staff who may also create CLA Groups on the project in EasyCLA. Everyone else is refused, whichever way they reach it.

**Why this priority**: It is a stakeholder decision for M4, and the ticket requires the limit from the first release of the wizard.

**Independent Test**: With a project admin who is not LF staff, try every wizard action directly. Nothing is created and no template, preview or project list is returned.

**Acceptance Scenarios**:

1. **Given** a project admin who is not LF staff, **When** any wizard request is made for them (name check, template list, preview, project list, create), **Then** it is refused and nothing is created.
2. **Given** an LF staff member who may not create CLA Groups on this project, **When** the same requests are made, **Then** they are refused in the same way.
3. **Given** a project that is not Active, **When** anyone opens EasyCLA for it, **Then** the lens shows its existing "only available for active projects" page and the wizard cannot be reached.
4. **Given** an LF staff member impersonating another user, **When** they open the wizard, **Then** they are sent back to the EasyCLA page, where Create is disabled.
5. **Given** a create request sent directly while impersonating, **When** it reaches the server, **Then** it is refused (`403 IMPERSONATION_READ_ONLY`) and nothing is created.

---

### User Story 3 - Name, description and CLA types are checked as in PCC (Priority: P2)

Step 1 catches a wrong name, a wrong description or a missing CLA type before the user can continue, with the messages PCC shows today.

**Why this priority**: The name is permanent and unique across EasyCLA. Catching mistakes in step 1 avoids a failed create at the end.

**Independent Test**: Enter each invalid value from the copy table and confirm the message and that Next stays disabled. Enter a name that another CLA Group uses and confirm it is refused.

**Acceptance Scenarios**:

1. **Given** step 1, **When** the user types a name that breaks a rule (first character, length, characters), **Then** the matching message from the copy table is shown under the field and Next is disabled.
2. **Given** a name that passes the rules, **When** EasyCLA reports that another CLA Group already uses it (in any project, ignoring upper and lower case), **Then** EasyCLA's message is shown under the field and Next is disabled.
3. **Given** a name that passes the rules and is free, **When** the check returns, **Then** "Valid CLA Group Name" is shown.
4. **Given** a description is typed, **When** it breaks a rule, **Then** the matching description message is shown and Next is disabled. An empty description is accepted.
5. **Given** no CLA type is ticked, **Then** "Select at least one CLA type." is shown and Next is disabled.
6. **Given** exactly one CLA type is ticked, **Then** the warning for that choice is shown and Next stays enabled.

---

### User Story 4 - Review the template and the generated documents (Priority: P2)

On step 2 the user picks a template, checks the project name and the legal entity name that will be printed on the CLA, enters the contact e-mail and reads the documents EasyCLA generates, before anything is created.

**Why this priority**: The CLA is a legal document. A wrong entity name or contact on a signed CLA is hard to correct afterwards.

**Independent Test**: Pick each template, enter an e-mail and confirm the previews show the project name, entity name and e-mail. Confirm the legal guidance is visible and that a project with no entity name cannot continue.

**Acceptance Scenarios**:

1. **Given** step 2, **When** it opens, **Then** the user sees the support note, the template list, the project name and the full entity name (both read-only), the legal guidance and the contact e-mail field, as in the prototype.
2. **Given** a template is picked and a valid e-mail is entered, **When** the user stops typing, **Then** a preview of each chosen CLA type is generated by EasyCLA and shown, Corporate first, each under its own heading.
3. **Given** previews are shown, **When** the user changes the template or the e-mail, **Then** the previews are generated again with the new values.
4. **Given** the template or the e-mail is missing or the e-mail is invalid, **Then** "Preview available once all fields are provided." is shown and Next is disabled.
5. **Given** previews are shown, **When** the user presses "Download Reviewed Template", **Then** the previewed documents are downloaded.
6. **Given** the project's legal entity name cannot be found, **When** step 2 opens, **Then** the user cannot continue and is told to contact the LF legal team, as in the legal guidance.
7. **Given** a preview cannot be generated, **Then** an error message is shown, Next stays disabled, and the user can try again.

---

### User Story 5 - Choose the projects the CLA Group covers (Priority: P2)

On step 3 the user sees the project and the projects under it and chooses which ones the new CLA Group covers. A project that already belongs to a CLA Group cannot be picked.

**Why this priority**: A project can belong to only one CLA Group, and the choice at Project Group level cannot be undone.

**Independent Test**: On a top-level project group where one project already has a CLA Group, open step 3 and confirm that project is marked as taken, that only Active projects are listed, that the Project Group row is locked with its note, and that ticking one project locks its siblings. The confirmation is tested separately, on a top-level project group with no CLA Group under it.

**Acceptance Scenarios**:

1. **Given** a project with no projects under it, **When** step 3 opens, **Then** it shows that project alone, ticked and fixed, with "This CLA Group will cover <project>.", and Finish is enabled.
2. **Given** a project with projects under it, **When** step 3 opens, **Then** it lists the project itself (marked "Project Group") with the number of its Active projects, and those projects under it.
3. **Given** a listed project already belongs to a CLA Group, **Then** its row cannot be ticked and shows "Already in <CLA Group name>".
4. **Given** nothing is ticked, **Then** Finish is disabled.
5. **Given** a project directly under The Linux Foundation with projects under it, and its Project Group row is ticked, **When** the user presses Finish, **Then** the "Foundation Level CLA group" confirmation is shown, and the CLA Group is created only after "Create Group".
6. **Given** a project under the Project Group is ticked, **Then** the other projects under it can no longer be ticked and say why, and unticking it frees them again.
7. **Given** only the Project Group row is ticked, **When** the CLA Group is created, **Then** it covers that project only: the projects under it are not enrolled and can still get a CLA Group of their own.
8. **Given** a project directly under The Linux Foundation, and the Project Group row and one project under it are both ticked, **When** the CLA Group is created, **Then** it covers exactly those two.
9. **Given** a top-level Project Group with a project that already belongs to a CLA Group, **Then** the Project Group row cannot be ticked and the note "A Project Group level CLA Group isn't available because some of its projects already belong to another CLA Group." is shown.
10. **Given** a project whose parent is not The Linux Foundation, **When** the user ticks the project itself, **Then** the projects under it can no longer be ticked, and the other way round.
11. **Given** a project "Child" under "Parent", **When** a CLA Group for Child alone is created from Parent's page, **Then** the result is the same as creating it from Child's page with the same entries, except for the project name printed on the documents.

---

### User Story 6 - Cancel, leave and recover from a failure (Priority: P3)

The user can go back without losing entries, cancel on purpose, is warned before losing entries by accident, and can try again when creation fails.

**Why this priority**: The wizard is used a few times a year by a small group, so recovery matters less than the main path, but a failed create must never leave the user guessing.

**Independent Test**: Fill steps 1 and 2, go back and forward, then cancel. Force a failed create and confirm the entries are kept and the retry works.

**Acceptance Scenarios**:

1. **Given** steps 2 or 3, **When** the user presses Go Back, **Then** the previous step shows the earlier entries.
2. **Given** step 1 with something entered, **When** the user presses Go Back or the EasyCLA breadcrumb, **Then** "Are you sure you wish to cancel?" is asked, and Yes returns to the EasyCLA page with nothing created.
3. **Given** the user has typed something, **When** they leave the wizard another way (another page, reload, closing the tab), **Then** they are asked to confirm first.
4. **Given** Finish was pressed, **When** EasyCLA refuses or cannot be reached, **Then** an error message is shown, the entries are kept and Finish can be pressed again.
5. **Given** Finish is in progress, **Then** Finish and Go Back are disabled and a second press creates nothing.

### Edge Cases

- **The name is taken between step 1 and Finish.** The create is refused. The message says a CLA Group with this name already exists and asks the user to check the CLA Groups list before choosing another name. This also covers a create that succeeded although an error was reported.
- **A project is added to another CLA Group between step 3 and Finish.** The create is refused, the user is told, and step 3 shows the fresh state when they return to it.
- **The name check cannot be reached, or EasyCLA could not look the name up.** The field says the name could not be checked, Next stays disabled, and editing the name checks again. Only EasyCLA's "already exists" answer counts as taken.
- **EasyCLA refuses a name that passes PCC's rule.** EasyCLA's own pattern wants at least two letters or numbers, so it refuses a name like `C++`. The field shows a name error, Next stays disabled, and there is no retry.
- **The user goes back to step 1 and changes the CLA types.** Step 2 shows previews for the new choice only.
- **The wizard is opened on one project and another project is picked in step 3.** The documents still carry the name and entity of the project the wizard was opened on, as in PCC.
- **No project can be picked.** The project is already in a CLA Group and has no free Active project under it. The wizard shows no steps and says "Cannot create CLA Group. CLA group already available for this project", as PCC does. When the projects under a top-level project already have their own CLA Groups and none is free, it says "Cannot create CLA Group. All projects here are already in a CLA Group". When nothing can be picked for another reason, it says "Cannot create CLA Group. No active projects are available".
- **The CLA Group is created but a document is missing.** EasyCLA can create the CLA Group although a document could not be generated. The lens checks the result, opens the new CLA Group and says which document is missing and that support is needed. It never shows the plain success message in this case.
- **A project two levels below the page.** It is not listed. Its CLA Group is created from its own EasyCLA page.
- **Some projects under the Project Group already have their own CLA Group.** On a top-level project the Project Group row cannot be ticked, with the prototype's note; below the top it stays free. The free projects under it can still get a CLA Group.
- **A leftover record in EasyCLA.** A few production projects have an old record in EasyCLA without a CLA Group. They look free, and EasyCLA refuses them on create. The user gets the "project was added to another CLA Group" message and support removes the record.
- **A listed project has no match in EasyCLA.** Its row cannot be ticked and says it is not available in EasyCLA. A lookup that got no answer is not a missing match: step 3 then shows the error with a retry.
- **The project list cannot be loaded.** Step 3 shows an error with a retry, never an empty list.
- **The Linux Foundation root project.** It is never offered and never sent to EasyCLA.
- **The EasyCLA feature flag is off.** The wizard does not exist, as for the rest of EasyCLA in the lens.
- **Creation takes several seconds** because EasyCLA generates the documents. The user sees progress the whole time.

## Requirements _(mandatory)_

### Functional Requirements

#### Access

- **FR-001**: The wizard MUST work only for a user who is LF staff and who may create CLA Groups on the project in EasyCLA. LF staff is decided the same way as for PDF downloads and CSV exports in the lens.
- **FR-002**: Every wizard request (name check, template list, preview, project list, create) MUST be refused for any other user, also when it is made directly.
- **FR-003**: The wizard MUST be reachable only for Active projects and only when EasyCLA in the Project Lens is switched on, as the rest of the EasyCLA section.
- **FR-004**: Nothing MUST be created while the user is impersonating someone.

#### Step 1: name and CLA types

- **FR-005**: The page MUST be titled "Add new CLA Group", show the breadcrumb "EasyCLA / Add new CLA Group" and the three steps with the prototype's labels: "CLA Group Name" (Name CLA type), "Edit/Review Template" (Template, Info, PDF), "Select Projects" (Projects under CLA Group).
- **FR-006**: The name is required and MUST pass the same check as in PCC: it starts with a letter, a digit or an underscore, is 2 to 100 characters long, and contains only letters, digits, spaces and the punctuation PCC accepts (`+ _ ( ) [ ] - . ,`). A name PCC accepts is accepted here, and a name PCC refuses is refused here. Spaces at the start and end are removed before checking.
- **FR-007**: A name that passes FR-006 MUST be checked with EasyCLA while the user types. A name used by any other CLA Group, in any project and ignoring upper and lower case, is refused with EasyCLA's message. Next waits for the answer.
- **FR-008**: The description is optional. When given, it MUST follow the same rules as the name with a length of 2 to 256 characters.
- **FR-009**: The user MUST tick at least one of "Corporate CLA (Signed by Companies)" and "Individual CLA (Signed by Individuals)". Neither is ticked at the start. When exactly one is ticked, the warning for that choice is shown.
- **FR-010**: The option "corporate contributors must also sign an ICLA" MUST NOT be offered. It is always off, as in PCC.
- **FR-011**: Both fields MUST show the prototype's info tips, and all messages MUST use the texts of the copy table below.

#### Step 2: template and preview

- **FR-012**: The template list MUST come from EasyCLA and show each template's name, with its description under the list once picked. No template is preselected. The note "If you want to use a different template than the ones listed, please contact support." is shown above.
- **FR-013**: "Project Name" MUST show the name of the project the wizard was opened on, read-only.
- **FR-014**: "Project Full Entity Name" MUST show the formal name of the project's legal entity, read-only. The legal entity is the project itself or its nearest legal parent that is an Incorporated Entity or a Series LLC, as PCC finds it.
- **FR-015**: When the legal entity or its name cannot be found, the user MUST NOT be able to continue, and the page MUST say so and point to the LF legal team.
- **FR-016**: The legal guidance MUST be shown as in the prototype: "If the project name or full entity name is wrong, stop here. Don't create the CLA Group. Contact the LF legal team at <legal@linuxfoundation.org>." with the link "Learn more about creating a CLA Group".
- **FR-017**: "Project CLA contact email" is required and MUST be a valid e-mail address. The helper text reads "Use a shared project address, not a personal email. It's printed on the CLA as the contact for questions."
- **FR-018**: Once a template is picked and the e-mail is valid, the lens MUST show a preview of each chosen CLA type, generated by EasyCLA from the template, the project name, the entity name and the e-mail. Previews are generated again when the template or the e-mail changes.
- **FR-019**: Next MUST be enabled only when a template is picked, the e-mail is valid, both names are present and the preview of every chosen CLA type is shown.
- **FR-020**: "Download Reviewed Template" MUST download the previewed documents and is enabled under the same condition as Next.

#### Step 3: projects

- **FR-021**: Step 3 MUST list the project the wizard was opened on and the Active projects directly under it, with the columns Name, Total Projects and Select. Projects that are not Active are not listed. Names, status and hierarchy come from the Project Lens's own project data.
- **FR-022**: A project that already belongs to a CLA Group in EasyCLA MUST NOT be selectable and MUST show "Already in <CLA Group name>", or "Already in a CLA Group" when EasyCLA does not give the name.
- **FR-023**: For a project with no projects under it, step 3 MUST show that project alone, ticked and fixed.
- **FR-024**: The user MUST be able to tick the project itself or one project under it, and nothing else, with one exception: on a project that sits directly under The Linux Foundation or has no parent, the project itself and one project under it can be ticked together. A row that can no longer be combined with the ticked ones is disabled, with the reason shown, until the tick is removed. Ticking the project itself enrolls only that project: the projects under it are not enrolled and can get a CLA Group of their own later. Only the ticked projects are sent to EasyCLA.
- **FR-036**: A top-level project itself MUST NOT be selectable when a project under it already belongs to a CLA Group. Below the top the project itself stays selectable. The note "A Project Group level CLA Group isn't available because some of its projects already belong to another CLA Group." is shown.
- **FR-025**: When the new CLA Group will be at Project Group level (the project itself is ticked, it has Active projects under it, and it sits directly under The Linux Foundation or has no parent), Finish MUST ask for confirmation before creating: title "Foundation Level CLA group", text "By creating a project level CLA group for all sub-projects are not reversible. Are you sure you wish to continue?", buttons "Cancel" and "Create Group".
- **FR-026**: Finish MUST be disabled until at least one project is ticked.

#### Creating

- **FR-027**: Finish MUST create the CLA Group in EasyCLA with the name, description, CLA types, template, the three template values and the ticked projects, and file it under the parent of the topmost ticked project, or under that project itself when its parent is The Linux Foundation or it has none.
- **FR-028**: While the CLA Group is being created, the lens MUST show progress and MUST NOT accept a second Finish.
- **FR-029**: On success the lens MUST show "CLA group created successfully" and open the new CLA Group on its Repositories tab. The project's CLA Group list MUST show the new CLA Group at once.
- **FR-030**: On failure the lens MUST keep all entries, show a message and allow another try. A refusal the user can fix (name already used, a project taken in the meantime) names the reason in plain words. Two answers have their own text: a refusal for missing rights (`403`) shows the staff-only message, and an answer EasyCLA did not confirm (`502`, `504`) shows "EasyCLA did not confirm the new CLA Group. Check the CLA Groups list before trying again." Any other failure shows "Error occurred while creating CLA group. Check the CLA Groups list before trying again. Please contact support for additional help." EasyCLA can fail after the CLA Group already exists, so these messages send the user to the list first.
- **FR-031**: The wizard MUST NOT save a draft. Leaving it discards the entries.
- **FR-034**: After EasyCLA answers that the CLA Group was created, the lens MUST check that a document exists for every chosen CLA type. When one is missing, it MUST open the new CLA Group and say which document is missing and that support is needed, instead of the success message.
- **FR-035**: When no project can be picked at all, the wizard MUST show the reason instead of its steps.

#### Leaving

- **FR-032**: Go Back on step 1 and the breadcrumb MUST ask "Are you sure you wish to cancel?" with "No" and "Yes" when something was entered. With nothing entered they leave at once (PCC always asks; here there is nothing to lose). Go Back on steps 2 and 3 returns to the previous step with the entries kept.
- **FR-033**: Leaving the wizard any other way after something was typed MUST ask for confirmation first.

### Copy

| Where                                    | Text                                                                                                                                                    | Source                                                         |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Name, empty                              | This field is required.                                                                                                                                 | PCC                                                            |
| Name, first character                    | CLA group name cannot start with a special character                                                                                                    | PCC                                                            |
| Name, length                             | CLA group name must be between 2-100 characters                                                                                                         | PCC                                                            |
| Name, characters                         | CLA group name can only contain + \_ () [] - . , special characters                                                                                     | PCC                                                            |
| Name, already used                       | EasyCLA's message, today "CLA Group with name <name> already exist"                                                                                     | EasyCLA, as PCC shows it                                       |
| Name, accepted                           | Valid CLA Group Name                                                                                                                                    | PCC                                                            |
| Description, first character             | CLA group description cannot start with a special character                                                                                             | PCC                                                            |
| Description, length                      | CLA group description must be between 2-256 characters                                                                                                  | PCC                                                            |
| Description, characters                  | CLA group description can only contain + \_ () [] - . , special characters                                                                              | PCC                                                            |
| No CLA type                              | Select at least one CLA type.                                                                                                                           | Prototype                                                      |
| Corporate CLA only                       | Warning: Your current selection only allows corporate contributors, individuals will not be allowed to contribute                                       | PCC                                                            |
| Individual CLA only                      | Warning: Your current selection only allows individual contributors. Companies will not be allowed to approve their employees                           | PCC                                                            |
| Contact e-mail, invalid                  | Please enter a valid email                                                                                                                              | PCC                                                            |
| Preview, not ready                       | Preview available once all fields are provided.                                                                                                         | PCC                                                            |
| Preview, failed                          | Error previewing template. Please contact support for additional help.                                                                                  | PCC                                                            |
| Step 3, intro                            | Select the projects this CLA Group covers. A project can belong to only one CLA Group.                                                                  | Prototype                                                      |
| Step 3, Project Group tip                | Please select this box if you want to create a CLA Group at Project Group Level                                                                         | PCC                                                            |
| Step 3, sibling of a ticked project      | Only one of these projects can be in a new CLA Group.                                                                                                   | New. PCC says "Cla group can not be created at sibling level." |
| Step 3, Project Group not available      | A Project Group level CLA Group isn't available because some of its projects already belong to another CLA Group.                                       | Prototype                                                      |
| Created                                  | CLA group created successfully                                                                                                                          | PCC                                                            |
| Create failed                            | Error occurred while creating CLA group. Check the CLA Groups list before trying again. Please contact support for additional help.                     | PCC, with the middle sentence added                            |
| Create not confirmed                     | EasyCLA did not confirm the new CLA Group. Check the CLA Groups list before trying again.                                                               | New                                                            |
| Finish, name already used                | A CLA Group with this name already exists. Check the CLA Groups list before choosing another name.                                                      | New                                                            |
| Finish, project taken in the meantime    | One of the projects was added to another CLA Group in the meantime.                                                                                     | New                                                            |
| Finish, selection no longer allowed      | These projects cannot be in one new CLA Group.                                                                                                          | New                                                            |
| Created, a document is missing           | The CLA Group was created, but its Corporate CLA document could not be generated. Please contact support. (Individual CLA: the same with "Individual".) | New                                                            |
| Step 1, name cannot be checked           | The name could not be checked. EasyCLA is not responding right now.                                                                                     | New                                                            |
| Step 1, EasyCLA refuses the name         | EasyCLA does not accept this CLA Group name. Use at least two letters or numbers.                                                                       | New                                                            |
| Step 2, legal entity missing             | The project's legal entity name could not be found. Contact the LF legal team at <legal@linuxfoundation.org>.                                           | New                                                            |
| Step 3, project EasyCLA does not know    | Not available in EasyCLA                                                                                                                                | New                                                            |
| Cannot create, project is in a CLA Group | CLA group already available for this project                                                                                                            | PCC                                                            |
| Cannot create, projects in CLA Groups    | All projects here are already in a CLA Group                                                                                                            | New                                                            |
| Cannot create, no project to pick        | No active projects are available                                                                                                                        | New                                                            |

Two PCC texts are kept as they are although their wording is rough (the name-taken message and the "Foundation Level CLA group" confirmation). A copy review can change them later without changing this spec's behaviour.

### Key Entities

- **CLA Group**: a named set of CLA requirements. Has a name (unique across EasyCLA), an optional description, the CLA types it asks for (Corporate, Individual or both), one template with its three values, the projects it covers, and the parent project it is filed under.
- **Template**: a CLA text offered by EasyCLA (today "Apache Style" and "ASWF 2020 v2.1"). Has a name, a description and three values filled per CLA Group: project name, project entity name, contact e-mail.
- **Preview document**: the Individual or Corporate CLA generated from a template and its three values, shown before the CLA Group exists.
- **Project row**: a project offered in step 3. Has a name, the number of Active projects under it, and whether it is free or already in a CLA Group (and which one).

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: An LF staff member can create a CLA Group for a single project in under 3 minutes, not counting the time spent reading the documents.
- **SC-002**: Every CLA Group created in the lens during testing shows the same name, description, CLA types, template and projects in PCC, and the EasyCLA check runs on a test pull request after a repository is connected to it.
- **SC-003**: Every row of the copy table is reproduced in testing with the listed text.
- **SC-004**: In testing, a user who is not LF staff creates no CLA Group and receives no wizard data, through the buttons, the wizard's address or a direct request.
- **SC-005**: Previews appear within 15 seconds of the last required entry, and Finish gives a result (success or a clear failure) within 30 seconds, in 95% of attempts.
- **SC-006**: No duplicate CLA Group results from pressing Finish twice or from retrying after a failure, across all test runs.

## Assumptions

- EasyCLA does not change. The wizard uses the name check, template list, preview and create that PCC uses today.
- The two buttons that open the wizard ("Set up EasyCLA" on a project with no CLA Groups, "Add new CLA Group" on the list), their disabled state for users who are not LF staff, and the guard on the wizard's address were built in [lfx-self-serve#6858](https://github.com/linuxfoundation/lfx-self-serve/issues/6858) and are on `main` ([lfx-self-serve#7876](https://github.com/linuxfoundation/lfx-self-serve/pull/7876)).
- EasyCLA in the Project Lens stays behind its M4 feature flag and its Active-project rule. This feature adds no flag of its own.
- Project names, status, hierarchy and legal entity come from the lens's own project data, and project identifiers are converted for EasyCLA the way the lens already does it.
- Spaces around the name, description and e-mail are removed. PCC does not do this for the name and description.
- Out of scope, each with its own ticket: editing the name and description, changing the template, enrolling and unenrolling projects after creation ([lfx-self-serve#6717](https://github.com/linuxfoundation/lfx-self-serve/issues/6717)); the entry buttons ([lfx-self-serve#6858](https://github.com/linuxfoundation/lfx-self-serve/issues/6858)); deleting a CLA Group; the prototype's "Use an existing CLA Group" card for a project that has none.
- Checked during planning, details in [research.md](./research.md):
  - The legal entity resolves to a named entity for all 87 projects enrolled in a production CLA Group, and for 1,361 of the 1,373 Active projects. The lens's project data carries the same fields.
  - EasyCLA does not report a document that could not be generated during creation, which is why FR-034 exists.
  - PCC's name check lets a few more punctuation characters through than its message names. The lens copies PCC's check as it is.
