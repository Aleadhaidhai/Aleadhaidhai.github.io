using UnrealBuildTool;

public class CampusWalk : ModuleRules
{
    public CampusWalk(ReadOnlyTargetRules Target) : base(Target)
    {
        PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
        PublicDependencyModuleNames.AddRange(new[] {
            "Core", "CoreUObject", "Engine", "InputCore", "Json", "ProceduralMeshComponent"
        });
    }
}
