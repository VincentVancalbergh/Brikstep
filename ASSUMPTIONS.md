# ASSUMPTIONS.md

## Scope of this first implementation

- **Primary Focus**: Implement the core functionality of Brikstep as described in the README, starting with the Game Design UI and the Description-to-3D-model pipeline.
- **User Interface**: Develop a basic UI that allows users to create, open, edit, and save a design document, with a focus on the Game Design UI and 3D Entity pipeline.
- **AI Model Integration**: Implement the ability to interact with both local and hosted AI models, allowing users to select models for different operations.
- **Cross-Platform Compatibility**: Ensure the application is built and tested for Windows first, with a focus on cross-platform compatibility where possible.

## Technology choices

- **Programming Language**: TypeScript, as specified in the README.
- **Development Environment**: Visual Studio Code, as specified in the README.
- **Build Tool**: `tsc` for TypeScript compilation, as specified in the README.
- **Testing Framework**: Node's built-in `node:test` for tests, as specified in the README.
- **File Handling**: `fs/promises` for file operations, as specified in the README.
- **HTTP Requests**: Global `fetch` for HTTP requests, as specified in the README.
- **VS Code API**: Only `src/extension.ts` and `src/ui/*.ts` may import the `vscode` module, as specified in the README.

## Assumptions

1. **UI Components**: The UI components will be built using React or a similar library to ensure reusability and maintainability.
   - **Why**: React is widely used for building complex UIs and integrates well with TypeScript.
   - **Maker Check**: Verify that React is suitable for the UI components and that it can be integrated with the VS Code API.

2. **Data Model Separation**: The data model will be separated from the VS Code API to ensure that tests can run without VS Code.
   - **Why**: This separation allows for unit testing of the data model logic independently.
   - **Maker Check**: Ensure that the data model does not import the `vscode` module and that it can be tested using Node's built-in testing framework.

3. **AI Model Selection**: The user will be able to select AI models for different operations, with support for both local and hosted models.
   - **Why**: This flexibility allows users to choose the best model for their needs and hardware capabilities.
   - **Maker Check**: Verify that the AI model selection logic is correctly implemented and that it can interact with both local and hosted models.

4. **File Structure**: The project will follow a standard TypeScript project structure, with `src` for source code, `out` for compiled code, and `test` for test files.
   - **Why**: This structure is common for TypeScript projects and makes it easy to manage and build the project.
   - **Maker Check**: Ensure that the project follows the specified file structure and that the build and test scripts are correctly configured.

5. **Cross-Platform Paths**: File paths will be handled using Node's built-in `path` module to ensure compatibility across different operating systems.
   - **Why**: This ensures that the application can be used on Windows, macOS, and Linux without modification.
   - **Maker Check**: Verify that file paths are correctly handled and that the application works as expected on different operating systems.

## Open questions for the maker

1. **UI Library**: Should we use React or another library for building the UI components?
2. **State Management**: How should we manage the state of the application, especially for the Game Design UI and 3D Entity pipeline?
3. **Error Handling**: How should we handle errors in the AI model interactions and file operations?
4. **Performance Optimization**: How should we optimize the performance of the application, especially when dealing with large files and complex operations?
5. **User Feedback**: How should we provide feedback to the user during long-running operations, such as AI model generation and file processing?
