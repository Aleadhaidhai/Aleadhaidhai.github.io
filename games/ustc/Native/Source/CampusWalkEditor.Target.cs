using UnrealBuildTool;

public class CampusWalkEditorTarget : TargetRules
{
    public CampusWalkEditorTarget(TargetInfo Target) : base(Target)
    {
        Type = TargetType.Editor;
        DefaultBuildSettings = BuildSettingsVersion.V5;
        ExtraModuleNames.Add("CampusWalk");
    }
}
