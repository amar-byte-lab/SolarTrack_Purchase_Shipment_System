using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SolarTrack.Backend.Migrations
{
    /// <inheritdoc />
    public partial class AddDiscomNameToInstallments : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "DiscomFullName",
                table: "installments",
                type: "nvarchar(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "DiscomShortName",
                table: "installments",
                type: "nvarchar(50)",
                maxLength: 50,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "DiscomFullName",
                table: "installments");

            migrationBuilder.DropColumn(
                name: "DiscomShortName",
                table: "installments");
        }
    }
}
