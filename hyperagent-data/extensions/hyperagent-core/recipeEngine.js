const fs = require('fs');
const path = require('path');
const shadowGit = require('./shadowGit');

class RecipeEngine {
    loadRecipes(recipesDir) {
        if (!fs.existsSync(recipesDir)) return [];
        const files = fs.readdirSync(recipesDir).filter(f => f.endsWith('.json'));
        const recipes = [];
        for (const f of files) {
            try {
                const content = fs.readFileSync(path.join(recipesDir, f), 'utf8');
                recipes.push(JSON.parse(content));
            } catch (e) {}
        }
        return recipes;
    }

    async executeRecipe(recipe, agentCore, workspaceRoot, onStepProgress) {
        // Auto-checkpoint before recipe execution
        await shadowGit.createCheckpoint(workspaceRoot, `Pre-recipe: ${recipe.title}`);

        const results = [];
        let contextAccumulator = `Recipe: ${recipe.title}\n`;

        for (let i = 0; i < recipe.steps.length; i++) {
            const step = recipe.steps[i];
            if (onStepProgress) {
                onStepProgress({
                    index: i,
                    total: recipe.steps.length,
                    stepName: step.name
                });
            }

            if (step.action === 'run_command') {
                const cmdOutput = await agentCore.executeTool('run_terminal_command', { command: step.command });
                results.push({ step: step.name, output: cmdOutput });
                contextAccumulator += `\n[Command: ${step.command}]\n${cmdOutput}\n`;
            } else if (step.action === 'ai_prompt') {
                const promptWithContext = `${step.prompt}\n\nContext from previous steps:\n${contextAccumulator}`;
                const aiOutput = await agentCore.runUserMessage(promptWithContext, {});
                results.push({ step: step.name, output: aiOutput });
                contextAccumulator += `\n[AI Step: ${step.name}]\n${aiOutput}\n`;
            }
        }

        return {
            success: true,
            recipeId: recipe.id,
            title: recipe.title,
            results
        };
    }

    saveRecipe(recipesDir, recipeData) {
        if (!fs.existsSync(recipesDir)) {
            fs.mkdirSync(recipesDir, { recursive: true });
        }
        const safeId = (recipeData.id || recipeData.title.toLowerCase().replace(/[^a-z0-9_-]/g, '-')).trim();
        recipeData.id = safeId;
        const filePath = path.join(recipesDir, `${safeId}.json`);
        fs.writeFileSync(filePath, JSON.stringify(recipeData, null, 2), 'utf8');
        return { success: true, filePath, recipe: recipeData };
    }

    deleteRecipe(recipesDir, recipeId) {
        const filePath = path.join(recipesDir, `${recipeId}.json`);
        if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
            return { success: true };
        }
        return { success: false, error: 'Recipe not found' };
    }
}

module.exports = new RecipeEngine();

