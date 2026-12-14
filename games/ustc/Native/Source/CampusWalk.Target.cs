using UnrealBuildTool;

public class CampusWalkTarget : TargetRules
{
    public CampusWalkTarget(TargetInfo Target) : base(Target)
    {
        Type = TargetType.Game;
        DefaultBuildSettings = BuildSettingsVersion.V5;
        ExtraModuleNames.Add("CampusWalk");
    }
}
